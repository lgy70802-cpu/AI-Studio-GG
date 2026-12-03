import { useEffect, useState, type FormEvent } from 'react';
import JSZip from 'jszip';
import { formatDateTime, getAuthToken } from '../api/client';

type Order = { order: string; model: string };
type ImportRow = { line: number; order: string; status: 'invalid' | 'duplicate' | 'new' | 'created' };
type RecordRow = {
  id: string; code: string; order_number: string | null; model: string | null;
  code_until: number | null; order_until: number | null; days: number | null; fixed_until: number | null;
  claimed_account: string | null; claimed_at: number | null; granted_until: number | null; disabled_at: number | null;
};

async function request<T>(path: string, body?: object): Promise<T> {
  const response = await fetch('/api/admin/pixbuddy-redemptions' + path, {
    method: body ? 'POST' : 'GET',
    headers: { Authorization: 'Bearer ' + getAuthToken(), 'Content-Type': 'application/json' },
    body: body && JSON.stringify(body),
  });
  const value = await response.json();
  if (!response.ok) throw new Error(value.error || '请求失败。');
  return value;
}

const orderColumns = ['订单号', '淘宝订单号', '订单编号', '主订单编号', 'order'];
const modelColumns = ['设备型号', '型号', '商品标题', '宝贝标题', '商品名称', 'model'];

function parseOrderTable(rows: string[][]): Order[] {
  const first = rows[0] ?? [];
  const orderColumn = first.findIndex(cell => orderColumns.includes(cell.trim()));
  const modelColumn = first.findIndex(cell => modelColumns.includes(cell.trim()));
  const header = orderColumn >= 0 && modelColumn >= 0;
  return (header ? rows.slice(1) : rows).filter(row => row.some(cell => cell?.trim())).map(row => ({
    order: row[header ? orderColumn : 0]?.trim() ?? '',
    model: row[header ? modelColumn : 1]?.match(/\bD(?:69|92)\b/i)?.[0].toUpperCase() ?? '',
  }));
}

function parseDelimitedOrders(content: string, delimiter: string) {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let quoted = false;
  for (let i = 0; i < content.length; i++) {
    const char = content[i];
    if (char === '"') {
      if (quoted && content[i + 1] === '"') { field += '"'; i++; }
      else if (quoted || !field) quoted = !quoted;
      else field += char;
    } else if (!quoted && char === delimiter) {
      row.push(field);
      field = '';
    } else if (!quoted && (char === '\r' || char === '\n')) {
      if (char === '\r' && content[i + 1] === '\n') i++;
      rows.push([...row, field]);
      row = [];
      field = '';
    } else field += char;
  }
  if (quoted) throw new Error('文件有未闭合的引号，请用 Excel 重新导出。');
  rows.push([...row, field]);
  return parseOrderTable(rows);
}

async function readOrders(file: File): Promise<Order[]> {
  if (file.size > 5_000_000) throw new Error('导入文件应小于 5 MB。');
  if (!/\.xlsx$/i.test(file.name)) {
    const content = (await file.text()).replace(/^\uFEFF/, '');
    return parseDelimitedOrders(content, /\.tsv$/i.test(file.name) ? '\t' : ',');
  }
  const zip = await JSZip.loadAsync(await file.arrayBuffer());
  async function xml(path: string) {
    const part = zip.file(path);
    return part ? new DOMParser().parseFromString(await part.async('text'), 'application/xml') : null;
  }
  const [sheet, strings] = await Promise.all([xml('xl/worksheets/sheet1.xml'), xml('xl/sharedStrings.xml')]);
  if (!sheet || sheet.querySelector('parsererror')) throw new Error('无法读取 Excel 第一个工作表。');
  const shared = Array.from(strings?.getElementsByTagName('si') ?? [], cell =>
    Array.from(cell.getElementsByTagName('t'), node => node.textContent).join(''));
  return parseOrderTable(Array.from(sheet.getElementsByTagName('row'), row => {
    const cells: string[] = [];
    for (const cell of row.getElementsByTagName('c')) {
      const reference = cell.getAttribute('r')?.match(/^[A-Z]+/)?.[0];
      if (!reference) continue;
      const column = Array.from(reference).reduce((value, letter) => value * 26 + letter.charCodeAt(0) - 64, 0) - 1;
      const type = cell.getAttribute('t');
      const value = cell.getElementsByTagName('v')[0]?.textContent ?? '';
      cells[column] = type === 's' ? shared[Number(value)] ?? '' :
        type === 'inlineStr' ? Array.from(cell.getElementsByTagName('t'), node => node.textContent).join('') :
        type === 'str' || (!type && /^\d{1,15}$/.test(value)) || (type === 'n' && /^\d{1,15}$/.test(value)) ? value : '';
    }
    return cells;
  }));
}

const entry = 'rounded border px-2 py-1';
const deadline = (value: FormDataEntryValue | null) => value ? new Date(String(value)).getTime() : null;
const displayDate = (value: number | null) => value ? formatDateTime(value) : '—';
const importStatus = { new: '待导入', duplicate: '重复', invalid: '格式错误', created: '已导入' };

export function PixBuddyRedemptions() {
  const [kind, setKind] = useState<'orders' | 'codes'>('orders');
  const [records, setRecords] = useState<RecordRow[]>([]);
  const [search, setSearch] = useState('');
  const [orders, setOrders] = useState<Order[]>([]);
  const [preview, setPreview] = useState<ImportRow[]>([]);
  const [pending, setPending] = useState<{rows: Order[]; codeUntil: number | null; orderUntil: number | null} | null>(null);
  const [status, setStatus] = useState('');
  const [busy, setBusy] = useState(false);
  const [fixed, setFixed] = useState(false);

  async function load() {
    setRecords((await request<{rows: RecordRow[]}>(`?kind=${kind}&search=${encodeURIComponent(search)}`)).rows);
  }
  async function run(action: () => Promise<void>) {
    setBusy(true);
    setStatus('');
    try { await action(); }
    catch (error) { setStatus((error as Error).message); }
    finally { setBusy(false); }
  }
  useEffect(() => { void run(load); }, [kind]);

  function previewOrders(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const order = String(form.get('order') ?? '').trim();
    const next = {
      rows: order ? [{order, model: String(form.get('model'))}, ...orders] : orders,
      codeUntil: deadline(form.get('codeUntil')), orderUntil: deadline(form.get('orderUntil')),
    };
    setPending(null);
    setPreview([]);
    void run(async () => {
      const result = await request<{rows: ImportRow[]}>('/orders', {...next, preview: true});
      setPreview(result.rows);
      setPending(next);
    });
  }

  return <section className="space-y-4 rounded-xl border bg-white p-4">
    <div className="flex flex-wrap gap-2">
      <button className={entry} disabled={busy} aria-pressed={kind === 'orders'} onClick={() => setKind('orders')}>淘宝订单兑换</button>
      <button className={entry} disabled={busy} aria-pressed={kind === 'codes'} onClick={() => setKind('codes')}>普通兑换码</button>
    </div>
    {kind === 'orders' ? <>
      <p className="text-sm">仅导入符合条件的 D69、D92 订单。Excel 第一张表需要「订单号」和「设备型号」两列，长订单号请保存为文本。支持 XLSX、CSV 和 TSV。</p>
      <form className="flex flex-wrap items-end gap-2" onSubmit={previewOrders}>
        <label className="grid gap-1 text-sm">手工录入订单号<input name="order" inputMode="numeric" maxLength={40} className={entry} /></label>
        <label className="grid gap-1 text-sm">设备型号<select name="model" className={entry}><option>D69</option><option>D92</option></select></label>
        <label className="grid gap-1 text-sm">批量文件<input type="file" accept=".xlsx,.csv,.tsv" disabled={busy} onChange={event => {
          const file = event.currentTarget.files?.[0];
          setOrders([]); setPending(null); setPreview([]);
          if (file) void run(async () => { const rows = await readOrders(file); setOrders(rows); setStatus(`已读取 ${rows.length} 行。`); });
        }} /></label>
        <label className="grid gap-1 text-sm">短码领取截止<input name="codeUntil" type="datetime-local" required className={entry} /></label>
        <label className="grid gap-1 text-sm">订单号领取截止（可选）<input name="orderUntil" type="datetime-local" className={entry} /></label>
        <button disabled={busy} className={entry}>预览导入</button>
      </form>
      {preview.length > 0 && <div className="space-y-2">
        <p className="text-sm">新增 {preview.filter(row => row.status === 'new' || row.status === 'created').length} · 重复 {preview.filter(row => row.status === 'duplicate').length} · 格式错误 {preview.filter(row => row.status === 'invalid').length}</p>
        <ul className="max-h-36 overflow-auto text-sm">{preview.map(row => <li key={row.line}>第 {row.line} 行 · {row.order || '空订单号'} · {importStatus[row.status]}</li>)}</ul>
        {pending && preview.some(row => row.status === 'new') && <button disabled={busy} className={entry} onClick={() => void run(async () => {
          setPreview((await request<{rows: ImportRow[]}>('/orders', pending)).rows);
          setPending(null);
          await load();
        })}>确认导入有效订单</button>}
      </div>}
    </> : <form className="flex flex-wrap items-end gap-2" onSubmit={event => {
      event.preventDefault();
      const values = new FormData(event.currentTarget);
      void run(async () => {
        await request('/codes', {
          count: Number(values.get('count')), codeUntil: deadline(values.get('codeUntil')),
          ...(fixed ? {fixedUntil: deadline(values.get('fixedUntil'))} : {days: Number(values.get('days'))}),
        });
        await load();
        setStatus('已生成兑换码。');
      });
    }}>
      <label className="grid gap-1 text-sm">生成数量<input name="count" type="number" min="1" max="500" defaultValue="1" required className={entry} /></label>
      <label className="grid gap-1 text-sm">领取截止<input name="codeUntil" type="datetime-local" required className={entry} /></label>
      <label className="grid gap-1 text-sm">续期方式<select value={String(fixed)} onChange={event => setFixed(event.target.value === 'true')} className={entry}>
        <option value="false">增加天数</option><option value="true">统一到期时间</option>
      </select></label>
      {fixed ? <label className="grid gap-1 text-sm">统一到期时间<input name="fixedUntil" type="datetime-local" required className={entry} /></label> :
        <label className="grid gap-1 text-sm">增加天数<input name="days" type="number" min="1" max="3650" defaultValue="7" required className={entry} /></label>}
      <button disabled={busy} className={entry}>生成 6 位码</button>
    </form>}
    <form className="flex gap-2" onSubmit={event => { event.preventDefault(); void run(load); }}>
      <input className={entry} aria-label="订单号或兑换码" placeholder="订单号或兑换码" value={search} onChange={event => setSearch(event.target.value)} />
      <button disabled={busy} className={entry}>查询</button>
    </form>
    {status && <p className="text-sm" role="status">{status}</p>}
    <div className="overflow-auto"><table className="w-full whitespace-nowrap text-left text-sm">
      <thead><tr>{(kind === 'orders' ? ['订单号', '型号'] : ['发放规则']).concat([
        '兑换码', '短码领取截止', ...(kind === 'orders' ? ['订单领取截止'] : []), '领取状态', '领取账号', '领取时间', '发放后到期', '操作',
      ]).map(label => <th className="p-2" key={label}>{label}</th>)}</tr></thead>
      <tbody>{records.map(row => <tr className="border-t" key={row.id}>
        {kind === 'orders' ? <><td className="p-2">{row.order_number}</td><td>{row.model}</td></> :
          <td className="p-2">{row.days ? `增加 ${row.days} 天` : displayDate(row.fixed_until)}</td>}
        <td className="p-2 font-mono">{row.code}</td><td className="p-2">{displayDate(row.code_until)}</td>
        {kind === 'orders' && <td className="p-2">{row.order_until ? displayDate(row.order_until) : '不限'}</td>}
        <td className="p-2">{row.disabled_at ? '已作废' : row.claimed_at ? '已领取' :
          row.code_until && row.code_until <= Date.now() && (!row.order_number || (row.order_until && row.order_until <= Date.now())) ? '已过期' : '待领取'}</td>
        <td className="p-2">{row.claimed_account || '—'}</td><td className="p-2">{displayDate(row.claimed_at)}</td>
        <td className="p-2">{displayDate(row.granted_until)}</td>
        <td className="space-x-2 p-2"><button className={entry} onClick={() => void run(async () => {
          await navigator.clipboard.writeText(row.code); setStatus('已复制兑换码。');
        })}>复制</button>
          {!row.claimed_at && !row.disabled_at && <button className={entry} disabled={busy} onClick={() => void run(async () => {
            await request('/' + row.id + '/disable', {}); await load();
          })}>作废</button>}</td>
      </tr>)}</tbody>
    </table></div>
  </section>;
}

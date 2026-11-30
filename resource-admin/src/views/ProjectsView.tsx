import { CreativeCanvas } from './CreativeCanvas';
import { editableDocument, fileIds } from '../shared/creative';
import React, { useEffect, useRef, useState } from 'react';
import { apiFetch } from '../api/client';
import {
  createDocument,
  projectTypes,
  type ProjectKind,
  type Project,
  type CreativeDocument,
} from '../shared/creative';

const base = '/api/admin/projects';
const button =
  'rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm hover:border-indigo-400 disabled:opacity-50';
const primary = button + ' bg-indigo-600! text-white';
const panel = 'rounded-2xl border border-slate-200 bg-white p-5 space-y-4';
const input = 'block mt-1 rounded-lg border border-slate-300 p-2 w-full';
type Summary = {
  id: string;
  name: string;
  kind: ProjectKind;
  revision: number;
  status: string;
};
type Version = { revision: number; created_at: number; operation: string };
const labels: Record<string, string> = {
  cover: '铺满',
  contain: '完整显示',
  stretch: '拉伸',
  solid: '纯色',
  gradient: '渐变',
  display: '显示',
  utility: '工具',
};
const send = (path: string, method: string, body: unknown) =>
  apiFetch<Project>(base + path, { method, body: JSON.stringify(body) });

export function ProjectsView({
  mode,
  search,
}: {
  mode: string;
  search: string;
}) {
  const [rows, setRows] = useState<Summary[]>([]),
    [project, setProject] = useState<Project | null>(null);
  const [query, setQuery] = useState(''),
    [kind, setKind] = useState(''),
    [status, setStatus] = useState('active');
  const [page, setPage] = useState(0),
    [reload, setReload] = useState(0),
    [error, setError] = useState('');
  const [creating, setCreating] = useState(false);
  const home = mode === 'dashboard',
    workshop = mode === 'workshop';
  const limit = home ? 3 : 24;
  useEffect(() => {
    if (mode === 'projects') {
      setQuery(search);
      setPage(0);
    }
  }, [mode, search]);
  useEffect(() => {
    let valid = true;
    const params = new URLSearchParams({
      q: query,
      kind,
      status,
      limit: String(limit),
      offset: String(page * limit),
    });
    apiFetch<Summary[]>(base + '?' + params)
      .then((data) => {
        if (valid) setRows(data);
      })
      .catch((e) => {
        if (valid) setError(e.message);
      });
    return () => {
      valid = false;
    };
  }, [query, kind, status, page, reload, limit]);
  async function create(kind: ProjectKind) {
    setCreating(true);
    setError('');
    try {
      setProject(
        await send('', 'POST', {
          document: createDocument(kind, '未命名' + projectTypes[kind].label),
        }),
      );
    } catch (e) {
      setError(String(e));
    } finally {
      setCreating(false);
    }
  }
  if (project)
    return (
      <ProjectDetail
        key={project.id}
        initial={project}
        close={() => {
          setProject(null);
          setReload((n) => n + 1);
        }}
      />
    );
  return (
    <section className={panel + ' mb-5'}>
      <h1 className="text-2xl font-bold">
        {home ? '创作工作台' : workshop ? '创作工坊' : '项目中心'}
      </h1>
      <div className="flex flex-wrap gap-2">
        {(Object.keys(projectTypes) as ProjectKind[]).map((k) => (
          <button
            disabled={creating}
            className={button}
            key={k}
            onClick={() => create(k)}
          >
            新建{projectTypes[k].label}工程
          </button>
        ))}
      </div>
      {error && <p role="alert">{error}</p>}
      {workshop ? (
        <p>
          现已开放基础属性编辑。专业创作器、插件 IDE 与 AI
          创作将在后续阶段开放。
        </p>
      ) : (
        <>
          {home ? (
            <h2>最近工程</h2>
          ) : (
            <div className="flex gap-2">
              <input
                aria-label="搜索项目"
                className={button}
                placeholder="搜索项目名称"
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value);
                  setPage(0);
                }}
              />
              <select
                aria-label="类型筛选"
                className={button}
                value={kind}
                onChange={(e) => {
                  setKind(e.target.value);
                  setPage(0);
                }}
              >
                <option value="">全部类型</option>
                {Object.entries(projectTypes).map(([k, t]) => (
                  <option key={k} value={k}>
                    {t.label}
                  </option>
                ))}
              </select>
              <select
                aria-label="归档筛选"
                className={button}
                value={status}
                onChange={(e) => {
                  setStatus(e.target.value);
                  setPage(0);
                }}
              >
                <option value="active">活动工程</option>
                <option value="archived">已归档</option>
              </select>
            </div>
          )}
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {rows.map((row) => (
              <button
                className={panel + ' text-left hover:border-indigo-400'}
                key={row.id}
                onClick={() =>
                  apiFetch<Project>(base + '/' + row.id)
                    .then(setProject)
                    .catch((e) => setError(e.message))
                }
              >
                <small>
                  {projectTypes[row.kind].label} · v{row.revision}
                </small>
                <strong className="block">{row.name}</strong>
              </button>
            ))}
          </div>
          {!rows.length && <p>没有匹配的工程</p>}
          {!home && (page > 0 || rows.length === limit) && (
            <div>
              <button
                className={button}
                disabled={!page}
                onClick={() => setPage(page - 1)}
              >
                上一页
              </button>
              <button
                className={button}
                disabled={rows.length < limit}
                onClick={() => setPage(page + 1)}
              >
                下一页
              </button>
            </div>
          )}
        </>
      )}
    </section>
  );
}

function ProjectDetail({
  initial,
  close,
}: {
  initial: Project;
  close: () => void;
}) {
  const [project, setProject] = useState(initial),
    [doc, setDoc] = useState(initial.document);
  const [busy, setBusy] = useState(false),
    [error, setError] = useState('');
  const [versions, setVersions] = useState<Version[]>([]),
    [assets, setAssets] = useState<
      { id: string; mime_type: string; file_name: string; storage_key: string }[]
    >([]);
  const request = useRef({ body: '', requestId: '' });
  const dirty = JSON.stringify(doc) !== JSON.stringify(project.document);
  const archived = project.status === 'archived';
  const type = projectTypes[doc.kind];
  useEffect(() => {
    let valid = true;
    Promise.all([
      apiFetch<Version[]>(base + '/' + project.id + '/versions'),
      apiFetch<typeof assets>(base + '/assets'),
    ])
      .then(([v, a]) => {
        if (valid) {
          setVersions(v);
          setAssets(a);
        }
      })
      .catch((e) => {
        if (valid) setError(e.message);
      });
    return () => {
      valid = false;
    };
  }, [project.id, project.revision]);
  async function change(path: string, method: string, fields: object) {
    const body = { revision: project.revision, ...fields };
    const signature = JSON.stringify([project.id, path, body]);
    if (request.current.body !== signature)
      request.current = { body: signature, requestId: crypto.randomUUID() };
    setBusy(true);
    setError('');
    try {
      const next = await send('/' + project.id + path, method, {
        ...body,
        requestId: request.current.requestId,
      });
      setProject(next);
      setDoc(next.document);
    } catch (e) {
      setError(String(e));
    } finally {
      setBusy(false);
    }
  }
  function edit(values: Partial<Pick<CreativeDocument, 'name' | 'description' | 'coverAssetId' | 'settings'>>) {
    setError('');
    setDoc({ ...doc, ...values });
  }
  useEffect(() => {
    if (!dirty || busy || error || archived) return;
    const timer = setTimeout(
      () => void change('/document', 'PUT', { document: doc }),
      1500,
    );
    return () => clearTimeout(timer);
  }, [doc, dirty, busy, error, archived]);
  useEffect(() => {
    if (!dirty && !busy) return;
    function leave(e: BeforeUnloadEvent) {
      e.preventDefault();
      e.returnValue = '';
    }
    function navigate(e: MouseEvent) {
      if (
        (e.target as HTMLElement).closest('aside nav button, header button') &&
        !window.confirm('工程尚未保存，确定离开？')
      ) {
        e.preventDefault();
        e.stopPropagation();
      }
    }
    window.addEventListener('beforeunload', leave);
    document.addEventListener('click', navigate, true);
    return () => {
      window.removeEventListener('beforeunload', leave);
      document.removeEventListener('click', navigate, true);
    };
  }, [dirty, busy]);
  return (
    <section className={panel}>
      <button
        className={button}
        disabled={busy}
        onClick={() => {
          if (!dirty || window.confirm('放弃未保存修改？')) close();
        }}
      >
        返回列表
      </button>
      <h1 className="text-2xl font-bold">{type.label}工程</h1>
      <p aria-live="polite">
        {busy
          ? '正在提交…'
          : error
            ? '操作失败'
            : dirty
              ? '待保存'
              : archived
                ? '已归档'
                : '已保存'}{' '}
        · v{project.revision} · {new Date(project.updated_at).toLocaleString()}
      </p>
      {error && <p role="alert">{error}</p>}
      <fieldset disabled={busy || archived} className="grid gap-3 max-w-xl">
        <label>
          工程名称
          <input
            className={input}
            maxLength={120}
            value={doc.name}
            onChange={(e) => edit({ name: e.target.value })}
          />
        </label>
        <label>
          描述
          <textarea
            className={input}
            value={doc.description}
            maxLength={4000}
            onChange={(e) => edit({ description: e.target.value })}
          />
        </label>
        <label>
          {type.field}
          <select
            className={input}
            value={doc.settings.preset}
            onChange={(e) =>
              edit({ settings: { ...doc.settings, preset: e.target.value } })
            }
          >
            {type.choices.map((v) => (
              <option key={v} value={v}>
                {labels[v] || v}
              </option>
            ))}
          </select>
        </label>
        <label>
          主色
          <input
            type="color"
            value={doc.settings.accent}
            onChange={(e) =>
              edit({ settings: { ...doc.settings, accent: e.target.value } })
            }
          />
        </label>
        <label>
          工程封面
          <select
            className={input}
            value={doc.coverAssetId || ''}
            onChange={(e) => edit({ coverAssetId: e.target.value || null })}
          >
            <option value="">无封面</option>
            {assets
              .filter((a) => a.mime_type.startsWith('image/'))
              .map((a) => (
                <option key={a.id} value={a.id}>
                  {a.file_name}
                </option>
              ))}
          </select>
        </label>
        <label>
          关联素材
          <select
            multiple
            className={input}
            aria-label="关联素材"
            value={fileIds(doc)}
            onChange={(e) => {
              const selected = Array.from(e.target.selectedOptions, option => option.value);
              setError('');
              if (doc.schemaVersion === '2.0.0') {
                const linked = new Set(doc.layouts.flatMap(layout => layout.layers.map(layer => layer.assetId)));
                const assets = doc.assets.filter(asset => selected.includes(asset.fileId) || linked.has(asset.assetId));
                for (const fileId of selected) {
                  if (!assets.some(asset => asset.fileId === fileId)) assets.push({assetId:fileId,fileId});
                }
                setDoc({...doc,assets});
              } else setDoc({...doc,assets:selected});
            }}
          >
            {assets.map((a) => (
              <option key={a.id} value={a.id}>
                {a.file_name}
              </option>
            ))}
          </select>
        </label>
        <button
          className={primary}
          disabled={!dirty}
          onClick={() => change('/document', 'PUT', { document: doc })}
        >
          保存工程
        </button>
      </fieldset>
      <div className="flex gap-2">
        <button
          className={button}
          disabled={busy || dirty || archived}
          onClick={() => change('/duplicate', 'POST', {})}
        >
          复制工程
        </button>
        <button
          className={button}
          disabled={busy || dirty}
          onClick={() =>
            change('', 'PATCH', { status: archived ? 'active' : 'archived' })
          }
        >
          {archived ? '恢复归档' : '归档工程'}
        </button>
      </div>
      <h2 className="font-bold">版本历史</h2>
      {versions.map((v) => (
        <div key={v.revision} className="flex gap-3 items-center">
          v{v.revision} · {new Date(v.created_at).toLocaleString()}{' '}
          <button
            disabled={
              busy || dirty || archived || v.revision === project.revision
            }
            className={button}
            onClick={() => {
              if (window.confirm('将此快照恢复为新的版本？'))
                void change('/restore/' + v.revision, 'POST', {});
            }}
          >
            恢复 v{v.revision}
          </button>
        </div>
      ))}
      <fieldset disabled={busy || archived}>
        <CreativeCanvas assets={assets} doc={editableDocument(doc)} onChange={next=>{setError('');setDoc(next)}} />
      </fieldset>
      <details>
        <summary>高级诊断（只读）</summary>
        <pre className="overflow-auto">{JSON.stringify(project, null, 2)}</pre>
      </details>
    </section>
  );
}

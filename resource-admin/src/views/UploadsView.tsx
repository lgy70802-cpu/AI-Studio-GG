import { AlertCircle, CheckCircle2, Layers, RefreshCw, RotateCw, UploadCloud } from 'lucide-react';
import React, { useEffect, useRef, useState } from 'react';
import { adminApi, formatBytes, formatDateTime } from '../api/client';
import type { CategoryItem, EntitlementTier, UploadTaskItem } from '../shared/types';

function makeValidTinyPngBlob(seedIndex: number): Blob {
  // Valid 1x1 PNG bytes with tiny IHDR + IDAT + IEND, or generate via offscreen canvas for varied D92/D69 sizes
  const canvas = document.createElement('canvas');
  const isPort = seedIndex % 2 === 1;
  canvas.width = isPort ? 120 : 320;
  canvas.height = isPort ? 320 : 80;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = seedIndex % 3 === 0 ? '#0F172A' : seedIndex % 3 === 1 ? '#1E293B' : '#042F2E';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = '#38BDF8';
    ctx.font = 'bold 16px sans-serif';
    ctx.fillText(`D92 BATCH #${seedIndex}`, 14, 42);
  }
  const dataUrl = canvas.toDataURL('image/png');
  const bstr = atob(dataUrl.split(',')[1]);
  const u8 = new Uint8Array(bstr.length);
  for (let i = 0; i < bstr.length; i++) u8[i] = bstr.charCodeAt(i);
  return new Blob([u8], { type: 'image/png' });
}

export const UploadsView: React.FC = () => {
  const [tasks, setTasks] = useState<UploadTaskItem[]>([]);
  const [categories, setCategories] = useState<CategoryItem[]>([]);
  const [selectedFiles, setSelectedFiles] = useState<File[]>([]);
  const [categoryId, setCategoryId] = useState('');
  const [tags, setTags] = useState('D92, 批量上传');
  const [entitlement, setEntitlement] = useState<EntitlementTier>('free');
  const [licenseInfo, setLicenseInfo] = useState('Official Studio Asset / SIL OFL');
  const [publishImmediately, setPublishImmediately] = useState(false);
  const [useChunked, setUseChunked] = useState(false);

  const [uploading, setUploading] = useState(false);
  const [progressText, setProgressText] = useState('');
  const [progressPct, setProgressPct] = useState(0);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Store failed chunked file in memory for immediate browser retry
  const failedChunkFileRef = useRef<Map<string, File>>(new Map());

  const loadTasks = async () => {
    try {
      const [tRes, cRes] = await Promise.all([adminApi.uploadTasks(), adminApi.categories()]);
      setTasks(tRes.tasks);
      setCategories(cRes.categories);
    } catch (err) {
      setError(err instanceof Error ? err.message : '读取上传任务失败');
    }
  };

  useEffect(() => {
    void loadTasks();
  }, []);

  const uploadSingleChunked = async (file: File) => {
    const chunkSize = 256 * 1024;
    const init = await adminApi.chunkInit({
      fileName: file.name,
      mimeType: file.type || 'application/octet-stream',
      totalSize: file.size,
      chunkSize,
    });
    failedChunkFileRef.current.set(init.uploadId, file);

    for (let idx = 0; idx < init.totalChunks; idx++) {
      const start = idx * init.chunkSize;
      const slice = file.slice(start, Math.min(file.size, start + init.chunkSize));
      await adminApi.chunkPart(init.uploadId, idx, slice);
      const pct = Math.round(((idx + 1) / init.totalChunks) * 90);
      setProgressPct(pct);
      setProgressText(`分片上传 ${file.name} (${idx + 1}/${init.totalChunks})`);
    }

    setProgressText(`正在校验格式、读取分辨率并生成缩略图: ${file.name}`);
    setProgressPct(95);
    await adminApi.chunkComplete(init.uploadId, {
      categoryId: categoryId || undefined,
      tags: tags.split(',').map((t) => t.trim()).filter(Boolean),
      entitlement,
      publishImmediately,
      licenseInfo,
    });
    failedChunkFileRef.current.delete(init.uploadId);
    setProgressPct(100);
  };

  const handleStartUpload = async () => {
    if (selectedFiles.length === 0) return;
    setUploading(true);
    setError(null);
    setNotice(null);
    setProgressPct(0);

    try {
      if (useChunked || selectedFiles.some((f) => f.size > 4 * 1024 * 1024)) {
        for (const f of selectedFiles) {
          await uploadSingleChunked(f);
        }
        setNotice(`已完成 ${selectedFiles.length} 个文件的分片校验上传。`);
      } else {
        // Upload in batches of 25 files per request
        const batchSize = 25;
        let okCount = 0;
        let failCount = 0;
        const errors: string[] = [];

        for (let i = 0; i < selectedFiles.length; i += batchSize) {
          const slice = selectedFiles.slice(i, i + batchSize);
          const fd = new FormData();
          if (categoryId) fd.append('categoryId', categoryId);
          fd.append('tags', tags);
          fd.append('entitlement', entitlement);
          fd.append('licenseInfo', licenseInfo);
          fd.append('publishImmediately', String(publishImmediately));
          for (const f of slice) fd.append('files', f);

          setProgressText(`正在上传并校验第 ${i + 1} - ${Math.min(selectedFiles.length, i + slice.length)} / ${selectedFiles.length} 个文件...`);
          const res = await adminApi.uploadDirect(fd);
          for (const r of res.results) {
            if (r.ok) okCount++;
            else {
              failCount++;
              if (r.error) errors.push(`${r.fileName}: ${r.error}`);
            }
          }
          setProgressPct(Math.round(((i + slice.length) / selectedFiles.length) * 100));
        }

        if (failCount > 0) {
          setError(`部分文件未通过校验：成功 ${okCount} 个，拦截/失败 ${failCount} 个 (${errors.slice(0, 3).join('; ')})`);
        } else {
          setNotice(`全部 ${okCount} 个文件已通过魔数校验、分辨率识别与缩略图生成并入库。`);
        }
      }

      setSelectedFiles([]);
      if (fileInputRef.current) fileInputRef.current.value = '';
      await loadTasks();
    } catch (err) {
      setError(err instanceof Error ? err.message : '上传失败');
      await loadTasks();
    } finally {
      setUploading(false);
    }
  };

  const handleBatch100Acceptance = async () => {
    setUploading(true);
    setError(null);
    setNotice(null);
    setProgressPct(0);
    try {
      const files: File[] = [];
      for (let i = 1; i <= 100; i++) {
        const blob = makeValidTinyPngBlob(i);
        files.push(new File([blob], `d92-batch-asset-${String(i).padStart(3, '0')}.png`, { type: 'image/png' }));
      }
      let okCount = 0;
      const batchSize = 25;
      for (let i = 0; i < files.length; i += batchSize) {
        const fd = new FormData();
        fd.append('categoryId', categoryId || 'cat-wallpaper');
        fd.append('tags', 'D92,批量验收100');
        fd.append('entitlement', 'free');
        fd.append('publishImmediately', 'true');
        for (const f of files.slice(i, i + batchSize)) fd.append('files', f);
        setProgressText(`批量上传 100 个真实 PNG 测试文件：${i + 1}-${i + batchSize}/100`);
        const res = await adminApi.uploadDirect(fd);
        okCount += res.results.filter((r) => r.ok).length;
        setProgressPct(i + batchSize);
      }
      setNotice(`批量上传 100 个资源验收完成：成功入库并发布 ${okCount}/100 个真实 PNG 资源（已自动识别横竖屏与缩略图）。`);
      await loadTasks();
    } catch (err) {
      setError(err instanceof Error ? err.message : '批量上传 100 测试失败');
    } finally {
      setUploading(false);
    }
  };

  const handleRetryTask = async (task: UploadTaskItem) => {
    try {
      await adminApi.chunkRetry(task.id);
      const memFile = failedChunkFileRef.current.get(task.id);
      if (memFile) {
        setUploading(true);
        await uploadSingleChunked(memFile);
        setUploading(false);
        setNotice(`任务 ${task.fileName} 重试上传成功。`);
      } else {
        setNotice(`任务状态已重置为可重试，请重新选择 ${task.fileName} 上传。`);
      }
      await loadTasks();
    } catch (err) {
      setUploading(false);
      setError(err instanceof Error ? err.message : '重试失败');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900 tracking-tight">上传任务与文件处理中心</h1>
          <p className="text-sm text-slate-500 mt-0.5">
            支持 JPG/PNG/WebP/GIF、MP4/WebM 视频、净化 SVG 矢量、OFL 字体与 .d92theme.json / .mirabox 主题包
          </p>
        </div>
        <button
          type="button"
          disabled={uploading}
          onClick={handleBatch100Acceptance}
          className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 disabled:opacity-50 flex items-center gap-1.5 whitespace-nowrap"
        >
          <Layers className="w-3.5 h-3.5" /> 验收工具：批量上传 100 个真实 PNG
        </button>
      </div>

      {/* Upload Composer */}
      <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
        <div
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            e.preventDefault();
            if (e.dataTransfer.files?.length) {
              setSelectedFiles(Array.from(e.dataTransfer.files));
            }
          }}
          className="border border-dashed border-slate-300 rounded-xl p-8 text-center bg-slate-50/50 hover:bg-slate-50 transition-colors"
        >
          <UploadCloud className="w-8 h-8 text-blue-600 mx-auto mb-2.5" />
          <div className="text-sm font-medium text-slate-900">
            拖拽素材、主题包或 .pixbuddyplugin 插件包到此处（最多 120 个）
          </div>
          <p className="text-xs text-slate-500 mt-1">
            服务端自动执行魔数验证、脚本拦截、宽高分辨率提取、横竖屏识别与缩略图生成
          </p>
          <input
            ref={fileInputRef}
            type="file"
            multiple
            onChange={(e) => setSelectedFiles(Array.from(e.target.files || []))}
            className="hidden"
            id="d92-file-picker"
          />
          <label
            htmlFor="d92-file-picker"
            className="inline-block mt-4 px-4 py-2 text-xs font-medium text-white bg-blue-600 rounded-lg hover:bg-blue-700 cursor-pointer"
          >
            选择文件 ({selectedFiles.length} 已选)
          </label>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">批量设置分类</label>
            <select
              value={categoryId}
              onChange={(e) => setCategoryId(e.target.value)}
              className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white"
            >
              <option value="">按文件类型自动归类</option>
              {categories.map((c) => (
                <option key={c.id} value={c.id}>{c.name}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">批量标签（逗号分隔）</label>
            <input
              type="text"
              value={tags}
              onChange={(e) => setTags(e.target.value)}
              className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">权益要求</label>
            <select
              value={entitlement}
              onChange={(e) => setEntitlement(e.target.value as EntitlementTier)}
              className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white"
            >
              <option value="free">免费 Free</option>
              <option value="pro">专业 Pro</option>
              <option value="vip">尊享 VIP</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">字体/素材授权说明</label>
            <input
              type="text"
              value={licenseInfo}
              onChange={(e) => setLicenseInfo(e.target.value)}
              className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-4 pt-2 border-t border-slate-100">
          <div className="flex flex-wrap items-center gap-5 text-xs text-slate-700">
            <label className="flex items-center gap-2 cursor-pointer">
              <input type="checkbox" checked={publishImmediately} onChange={(e) => setPublishImmediately(e.target.checked)} />
              校验通过后直接发布上线（否则保存为草稿）
            </label>
            <label className="flex items-center gap-2 cursor-pointer">
              <input type="checkbox" checked={useChunked} onChange={(e) => setUseChunked(e.target.checked)} />
              强制启用大文件分片上传模式（256KB/片）
            </label>
          </div>

          <button
            type="button"
            disabled={uploading || selectedFiles.length === 0}
            onClick={handleStartUpload}
            className="px-5 py-2 text-xs font-medium text-white bg-blue-600 rounded-lg hover:bg-blue-700 disabled:opacity-40 whitespace-nowrap"
          >
            {uploading ? '处理中...' : `开始上传 (${selectedFiles.length})`}
          </button>
        </div>

        {uploading && (
          <div className="space-y-1.5">
            <div className="flex justify-between text-xs text-slate-600 font-mono tabular-nums">
              <span>{progressText}</span>
              <span>{progressPct}%</span>
            </div>
            <div className="h-2 bg-slate-100 rounded-full overflow-hidden">
              <div className="h-full bg-blue-600 transition-all duration-150" style={{ width: `${progressPct}%` }} />
            </div>
          </div>
        )}

        {notice && (
          <div className="rounded-lg bg-emerald-50 border border-emerald-200 px-3.5 py-2.5 text-xs text-emerald-800 flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{notice}</span>
          </div>
        )}
        {error && (
          <div className="rounded-lg bg-red-50 border border-red-200 px-3.5 py-2.5 text-xs text-red-700 flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}
      </div>

      {/* Upload Tasks History */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
          <h2 className="text-sm font-semibold text-slate-900">上传任务队列与解析结果</h2>
          <button
            type="button"
            onClick={loadTasks}
            className="text-xs font-medium text-slate-600 hover:text-slate-900 flex items-center gap-1"
          >
            <RefreshCw className="w-3.5 h-3.5" /> 刷新列表
          </button>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 text-slate-500 border-b border-slate-200">
              <tr>
                <th className="py-2.5 px-4 font-medium">文件名</th>
                <th className="py-2.5 px-4 font-medium">识别类型</th>
                <th className="py-2.5 px-4 font-medium">分辨率 / 横竖屏</th>
                <th className="py-2.5 px-4 font-medium">分片进度</th>
                <th className="py-2.5 px-4 font-medium">SHA-256 摘要</th>
                <th className="py-2.5 px-4 font-medium">状态</th>
                <th className="py-2.5 px-4 font-medium text-right">时间 / 操作</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {tasks.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-10 text-center text-slate-400">
                    暂无上传任务记录，请在上方拖拽或选择文件上传。
                  </td>
                </tr>
              ) : (
                tasks.map((t) => (
                  <tr key={t.id} className="hover:bg-slate-50/70">
                    <td className="py-2.5 px-4 font-medium text-slate-900">
                      <div>{t.fileName}</div>
                      <div className="text-slate-400 font-mono tabular-nums">{formatBytes(t.totalSize)}</div>
                    </td>
                    <td className="py-2.5 px-4 font-mono text-slate-600">{t.detectedKind || '—'}</td>
                    <td className="py-2.5 px-4 font-mono tabular-nums text-slate-600">
                      {t.detectedWidth && t.detectedHeight
                        ? `${t.detectedWidth}×${t.detectedHeight} (${t.detectedOrientation})`
                        : t.detectedKind === 'video' ? '无法识别' : '—'}
                    </td>
                    <td className="py-2.5 px-4 font-mono tabular-nums text-slate-600">
                      {t.uploadedChunks.length} / {t.totalChunks}
                    </td>
                    <td className="py-2.5 px-4 font-mono text-slate-500">
                      {t.sha256 ? `${t.sha256.slice(0, 14)}…` : '—'}
                    </td>
                    <td className="py-2.5 px-4">
                      <span
                        className={`font-medium ${
                          t.status === 'completed'
                            ? 'text-emerald-700'
                            : t.status === 'failed'
                            ? 'text-red-600'
                            : 'text-blue-600'
                        }`}
                      >
                        {t.status === 'completed' ? '已完成' : t.status === 'failed' ? '校验失败' : t.status}
                      </span>
                      {t.errorMessage && <div className="text-red-600 mt-0.5 max-w-xs">{t.errorMessage}</div>}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-500">
                      <div>{formatDateTime(t.updatedAt)}</div>
                      {t.status === 'failed' && (
                        <button
                          type="button"
                          onClick={() => handleRetryTask(t)}
                          className="mt-1 inline-flex items-center gap-1 text-blue-600 hover:text-blue-700 font-sans font-medium"
                        >
                          <RotateCw className="w-3 h-3" /> 重试任务
                        </button>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};

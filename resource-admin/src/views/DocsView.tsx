import React, { useEffect, useState } from 'react';
import { adminApi } from '../api/client';

export const DocsView: React.FC = () => {
  const [docs, setDocs] = useState<Array<{ name: string; content: string }>>([]);
  const [activeName, setActiveName] = useState('');

  useEffect(() => {
    adminApi.docs().then((res) => {
      setDocs(res.docs);
      if (res.docs.length > 0) setActiveName(res.docs[0].name);
    });
  }, []);

  const current = docs.find((d) => d.name === activeName);

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-xl font-bold text-slate-900 tracking-tight">架构设计文档与数据库迁移脚本</h1>
        <p className="text-sm text-slate-500 mt-0.5">
          PRD、页面地图、PostgreSQL DDL 迁移脚本、模板包协议 V2.0、API 契约与客户端兼容方案
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-4 bg-white border border-slate-200 rounded-xl p-3 space-y-1 h-fit">
          {docs.map((d) => (
            <button
              key={d.name}
              type="button"
              onClick={() => setActiveName(d.name)}
              className={`w-full text-left px-3 py-2 rounded-lg text-xs font-mono transition-colors ${
                activeName === d.name ? 'bg-blue-50 text-blue-700 font-semibold' : 'text-slate-700 hover:bg-slate-50'
              }`}
            >
              {d.name}
            </button>
          ))}
        </div>

        <div className="lg:col-span-8 bg-white border border-slate-200 rounded-xl p-6">
          {current ? (
            <pre className="text-xs font-mono text-slate-800 whitespace-pre-wrap leading-relaxed overflow-x-auto">
              {current.content}
            </pre>
          ) : (
            <div className="text-xs text-slate-400">正在加载文档...</div>
          )}
        </div>
      </div>
    </div>
  );
};

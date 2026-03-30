import { Routes, Route, NavLink, useLocation } from 'react-router-dom';
import {
  Plug, Database, GitBranch, Terminal, Activity, ChevronRight, Zap, Clock,
} from 'lucide-react';
import ConnectionsPage from './pages/ConnectionsPage';
import SourcesPage from './pages/SourcesPage';
import MappingsPage from './pages/MappingsPage';
import ProxyPage from './pages/ProxyPage';
import LogsPage from './pages/LogsPage';
import GatewayPage from './pages/GatewayPage';
import AsyncJobsPage from './pages/AsyncJobsPage';
import clsx from 'clsx';
import GatewayTesterPage from './pages/GatewayTesterPage';

const NAV = [
  { to: '/', label: 'Connections', icon: Plug, exact: true },
  { to: '/sources', label: 'Sources', icon: Database },
  { to: '/mappings', label: 'Mappings', icon: GitBranch },
  { to: '/gateway', label: 'Gateway', icon: Zap },
  { to: '/proxy', label: 'Proxy Tester', icon: Terminal },
  { to: '/async', label: 'Async Jobs', icon: Clock },
  { to: '/logs', label: 'Logs', icon: Activity },
];

export default function App() {
  const location = useLocation();

  return (
    <div className="flex h-screen overflow-hidden bg-[#F8FAFC]">
      {/* Sidebar */}
      <aside className="w-[260px] flex-shrink-0 bg-white border-r border-slate-200/60 flex flex-col shadow-[4px_0_24px_-12px_rgba(0,0,0,0.05)] z-10">
        <div className="p-5 border-b border-slate-100 flex items-center gap-3">
          <div className="w-8 h-8 rounded-xl bg-gradient-to-br from-blue-600 to-indigo-600 flex items-center justify-center shadow-md shadow-blue-500/20">
            <Zap size={16} className="text-white" />
          </div>
          <div>
            <p className="text-[15px] font-bold text-slate-900 leading-tight tracking-tight">API Builder</p>
            <p className="text-[11px] font-semibold text-blue-600 mt-0.5 tracking-wide uppercase">Studio</p>
          </div>
        </div>

        <nav className="flex-1 px-3 py-4 space-y-1 overflow-y-auto">
          <p className="px-3 pb-2 text-[11px] font-bold text-slate-400 uppercase tracking-wider">
            Workspace
          </p>
          {NAV.map(({ to, label, icon: Icon, exact }) => {
            const isActive = exact ? location.pathname === to : location.pathname.startsWith(to);
            return (
              <NavLink key={to} to={to} className={clsx('nav-item', isActive && 'active')}>
                <Icon size={16} className={clsx('transition-transform', isActive ? 'text-blue-600' : 'text-slate-400')} />
                <span>{label}</span>
                {isActive && <div className="ml-auto w-1.5 h-1.5 rounded-full bg-blue-600 shadow-[0_0_6px_rgba(37,99,235,0.6)]" />}
              </NavLink>
            );
          })}
        </nav>

        <div className="p-4 border-t border-slate-100 bg-slate-50/50">
          <a
            href="http://localhost:3001/docs"
            target="_blank"
            rel="noreferrer"
            className="flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-xs font-semibold text-slate-600 hover:bg-white hover:text-slate-900 border border-transparent hover:border-slate-200 hover:shadow-sm transition-all"
          >
            <div className="w-6 h-6 rounded-lg bg-slate-200/50 flex items-center justify-center">
              <Terminal size={12} className="text-slate-500" />
            </div>
            Swagger Docs ↗
          </a>
        </div>
      </aside>

      {/* Main content area */}
      <div className="flex-1 flex flex-col min-w-0 overflow-hidden relative">
        {/* Top Navbar */}
        <header className="h-[65px] flex-shrink-0 bg-white/70 backdrop-blur-md border-b border-slate-200/60 px-6 flex items-center justify-between z-10">
          <div className="flex items-center gap-2 text-sm text-slate-500 font-medium">
            <span className="text-slate-400">Project Workspace</span>
            <ChevronRight size={14} className="text-slate-300" />
            <span className="text-slate-900">
              {NAV.find(n => (n.exact ? location.pathname === n.to : location.pathname.startsWith(n.to)))?.label || 'Gateway'}
            </span>
          </div>

          <div className="flex items-center gap-4">
            <div className="flex items-center gap-3">
              <span className="text-sm font-semibold text-slate-700">Admin User</span>
              <div className="w-8 h-8 rounded-full bg-gradient-to-tr from-indigo-100 to-blue-100 border border-blue-200 flex items-center justify-center text-blue-700 font-bold text-xs ring-2 ring-white shadow-sm">
                A
              </div>
            </div>
          </div>
        </header>

        {/* Scrollable Page */}
        <main className="flex-1 overflow-auto p-2">
          <div className="max-w-[1400px] mx-auto h-full">
            <Routes>
              <Route path="/" element={<ConnectionsPage />} />
              <Route path="/sources" element={<SourcesPage />} />
              <Route path="/mappings" element={<MappingsPage />} />
              <Route path="/mappings/:profileId" element={<MappingsPage />} />
              <Route path="/gateway" element={<GatewayPage />} />
              <Route path="/proxy" element={<ProxyPage />} />
              <Route path="/async" element={<AsyncJobsPage />} />
              <Route path="/logs" element={<LogsPage />} />
            </Routes>
          </div>
        </main>
      </div>
    </div>
  );
}

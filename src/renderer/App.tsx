import { useEffect, useRef } from 'react';
import { AnimatePresence, motion, MotionConfig } from 'framer-motion';
import { BrandMark } from './components/BrandMark';
import { ConfirmDialog } from './components/ConfirmDialog';
import { Sidebar } from './components/Sidebar';
import { Toasts } from './components/Toasts';
import { Topbar } from './components/Topbar';
import { UpdateCenter } from './components/UpdateCenter';
import { ActivityPage } from './pages/Activity';
import { Dashboard } from './pages/Dashboard';
import { EnvEditor } from './pages/EnvEditor';
import { EnvironmentsPage } from './pages/Environments';
import { ProxiesPage } from './pages/Proxies';
import { Settings } from './pages/Settings';
import { AppProvider, useApp, useAppShell } from './state/AppContext';

function BootScreen() {
  return (
    <div className="boot" role="status" aria-live="polite">
      <div className="boot__inner">
        <div className="boot__mark"><BrandMark size={60} /></div>
        <div className="boot__word">Vela<span>.</span></div>
        <div className="boot__line" aria-hidden="true" />
        <span className="boot__sub">正在打开工作台</span>
      </div>
    </div>
  );
}

function AppShell() {
  const { loading, page } = useApp();
  const { editor, closeEnvEditor, handleProfileSaved } = useAppShell();
  const contentRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (contentRef.current) contentRef.current.scrollTop = 0;
  }, [page]);

  if (loading) return <BootScreen />;

  let pageContent: React.ReactNode;
  switch (page) {
    case 'environments':
      pageContent = <EnvironmentsPage />;
      break;
    case 'proxies':
      pageContent = <ProxiesPage />;
      break;
    case 'activity':
      pageContent = <ActivityPage />;
      break;
    case 'settings':
      pageContent = <Settings />;
      break;
    case 'dashboard':
    default:
      pageContent = <Dashboard />;
      break;
  }

  return (
    <div className="app-shell">
      <Sidebar />
      <div className="app-main">
        <Topbar />
        <main className="app-content" id="main-content" ref={contentRef}>
          <AnimatePresence mode="wait" initial={false}>
            <motion.div
              key={page}
              className="app-page"
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -3, transition: { duration: 0.055, ease: 'easeIn' } }}
              transition={{ duration: 0.15, ease: [0.22, 1, 0.36, 1] }}
            >
              {pageContent}
            </motion.div>
          </AnimatePresence>
        </main>
      </div>

      <EnvEditor
        open={editor.open}
        profile={editor.profile}
        onClose={closeEnvEditor}
        onSaved={handleProfileSaved}
      />
      <UpdateCenter />
      <ConfirmDialog />
      <Toasts />
    </div>
  );
}

export default function App() {
  return (
    <MotionConfig reducedMotion="user">
      <AppProvider>
        <AppShell />
      </AppProvider>
    </MotionConfig>
  );
}

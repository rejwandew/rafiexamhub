import React, { useEffect, useState } from 'react';
import { AlertTriangle, GraduationCap, LogOut, Shield, Wrench } from 'lucide-react';
import { StudentExamPortal } from './components/StudentExamPortal';
import { TeacherAdminPortal } from './components/TeacherAdminPortal';
import {
  signInWithGoogle,
  signOutUser,
  subscribeAuth,
  type AppUser,
} from './lib/auth';
import { subscribeQuizzes } from './lib/examService';
import type { QuizDefinition } from './types/quiz';

export const App: React.FC = () => {
  const [user, setUser] = useState<AppUser | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [authBusy, setAuthBusy] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const [role, setRole] = useState<'student' | 'admin'>('student');
  const [quizzes, setQuizzes] = useState<QuizDefinition[]>([]);
  const [loadingQuizzes, setLoadingQuizzes] = useState(true);
  const [dbError, setDbError] = useState<string | null>(null);

  useEffect(() => {
    const unsub = subscribeAuth((u) => {
      setUser(u);
      setAuthReady(true);
    });
    return () => unsub();
  }, []);

  useEffect(() => {
    if (!user) return;
    const unsub = subscribeQuizzes(
      (list) => {
        setQuizzes(list);
        setLoadingQuizzes(false);
        setDbError(null);
      },
      (err) => {
        setLoadingQuizzes(false);
        setDbError(
          `Firebase Realtime Database error: ${err.message}. Verify RTDB is enabled and rules allow read/write.`
        );
      }
    );
    const fallback = window.setTimeout(() => setLoadingQuizzes(false), 5000);
    return () => {
      unsub();
      window.clearTimeout(fallback);
    };
  }, [user]);

  const handleGoogleSignIn = async () => {
    setAuthBusy(true);
    setAuthError(null);
    try {
      await signInWithGoogle();
    } catch (err) {
      setAuthError(
        err instanceof Error
          ? err.message
          : 'Google sign-in failed. Please enable Google sign-in in Firebase Auth.'
      );
    } finally {
      setAuthBusy(false);
    }
  };

  const handleSignOut = async () => {
    await signOutUser();
    setRole('student');
  };

  // ── Authentication gate: Google sign-in is mandatory for everyone ──
  if (!authReady) {
    return (
      <div className="auth-loading">
        <div className="brand-badge">
          <Shield size={26} />
        </div>
        <p>Checking your session...</p>
      </div>
    );
  }

  if (!user) {
    return (
      <div className="auth-gate">
        <div className="card auth-card">
          <div className="brand-badge">
            <Shield size={26} />
          </div>
          <h1>ShieldExam</h1>
          <p className="muted">
            Anti-Theft Proctored Exam Platform. Sign in with your Google account to
            continue — students get their exam hub, teachers get the Admin Studio.
          </p>
          {authError && (
            <div className="alert alert-danger">
              <AlertTriangle size={16} />
              <span>{authError}</span>
            </div>
          )}
          <button
            type="button"
            className="btn btn-primary btn-lg"
            disabled={authBusy}
            onClick={() => void handleGoogleSignIn()}
          >
            {authBusy ? 'Opening Google Sign-In…' : 'Sign in with Google'}
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="app-root">
      <header className="main-navbar">
        <div className="brand">
          <div className="brand-badge">
            <Shield size={20} />
          </div>
          <div>
            <span className="brand-title">ShieldExam</span>
            <span className="brand-sub">Anti-Theft Proctored Exam Platform</span>
          </div>
        </div>

        <nav className="role-switcher" aria-label="Portal Mode">
          {user.role === 'admin' && (
            <button
              type="button"
              className={`role-btn ${role === 'admin' ? 'active' : ''}`}
              onClick={() => setRole('admin')}
            >
              <Wrench size={17} />
              Teacher / Admin Studio
            </button>
          )}
          <button
            type="button"
            className={`role-btn ${role === 'student' ? 'active' : ''}`}
            onClick={() => setRole('student')}
          >
            <GraduationCap size={17} />
            Student Hub
          </button>
          <div className="user-chip">
            {user.photoURL ? (
              <img src={user.photoURL} alt="" referrerPolicy="no-referrer" />
            ) : null}
            <span title={user.email}>
              {user.displayName || user.email}
              <small>{user.role === 'admin' ? 'Admin' : 'Student'}</small>
            </span>
            <button
              type="button"
              className="icon-btn"
              title="Sign out"
              onClick={() => void handleSignOut()}
            >
              <LogOut size={15} />
            </button>
          </div>
        </nav>
      </header>

      <main>
        {role === 'student' ? (
          <StudentExamPortal
            quizzes={quizzes}
            loadingQuizzes={loadingQuizzes}
            dbError={dbError}
            user={user}
          />
        ) : user.role === 'admin' ? (
          <TeacherAdminPortal
            quizzes={quizzes}
            dbError={dbError}
            adminEmail={user.email}
            onSignOut={handleSignOut}
          />
        ) : null}
      </main>
    </div>
  );
};

export default App;

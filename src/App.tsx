import React, { useEffect, useState } from 'react';
import { Shield, GraduationCap, Wrench } from 'lucide-react';
import { StudentExamPortal } from './components/StudentExamPortal';
import { TeacherAdminPortal } from './components/TeacherAdminPortal';
import { subscribeQuizzes } from './lib/examService';
import type { QuizDefinition } from './types/quiz';

export const App: React.FC = () => {
  const [role, setRole] = useState<'student' | 'admin'>('student');
  const [quizzes, setQuizzes] = useState<QuizDefinition[]>([]);
  const [loadingQuizzes, setLoadingQuizzes] = useState(true);
  const [dbError, setDbError] = useState<string | null>(null);

  useEffect(() => {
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

    // Fallback timeout if RTDB URL is unreachable so UI never hangs indefinitely
    const fallback = window.setTimeout(() => {
      setLoadingQuizzes(false);
    }, 5000);

    return () => {
      unsub();
      window.clearTimeout(fallback);
    };
  }, []);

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
          <button
            type="button"
            className={`role-btn ${role === 'student' ? 'active' : ''}`}
            onClick={() => setRole('student')}
          >
            <GraduationCap size={17} />
            Student Exam
          </button>
          <button
            type="button"
            className={`role-btn ${role === 'admin' ? 'active' : ''}`}
            onClick={() => setRole('admin')}
          >
            <Wrench size={17} />
            Teacher / Admin Studio
          </button>
        </nav>
      </header>

      <main>
        {role === 'student' ? (
          <StudentExamPortal
            quizzes={quizzes}
            loadingQuizzes={loadingQuizzes}
            dbError={dbError}
          />
        ) : (
          <TeacherAdminPortal quizzes={quizzes} dbError={dbError} />
        )}
      </main>
    </div>
  );
};

export default App;

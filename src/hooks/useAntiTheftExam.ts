import { useCallback, useEffect, useRef, useState } from 'react';
import type { SubmissionReason, ViolationEvent } from '../types/quiz';

interface UseAntiTheftExamOptions {
  isExamActive: boolean;
  strictWindowSwitch: boolean;
  strictScreenshotBlock: boolean;
  onViolationLogged: (event: ViolationEvent) => void;
  onAutoSubmit: (reason: SubmissionReason, event: ViolationEvent) => void;
}

export function useAntiTheftExam({
  isExamActive,
  strictWindowSwitch,
  strictScreenshotBlock,
  onViolationLogged,
  onAutoSubmit,
}: UseAntiTheftExamOptions) {
  const [isFullscreen, setIsFullscreen] = useState<boolean>(
    typeof document !== 'undefined' ? Boolean(document.fullscreenElement) : false
  );
  const [privacyShieldReason, setPrivacyShieldReason] = useState<string | null>(null);
  const [warningBanner, setWarningBanner] = useState<string | null>(null);

  const armedFullscreenRef = useRef(false);
  const graceUntilRef = useRef(0);
  const autoSubmittedRef = useRef(false);
  const shieldTimerRef = useRef<number | null>(null);

  const flashWarning = useCallback((msg: string) => {
    setWarningBanner(msg);
    window.setTimeout(() => {
      setWarningBanner((prev) => (prev === msg ? null : prev));
    }, 3500);
  }, []);

  const activatePrivacyShield = useCallback((reason: string, durationMs = 2000) => {
    setPrivacyShieldReason(reason);
    if (shieldTimerRef.current) {
      window.clearTimeout(shieldTimerRef.current);
    }
    if (durationMs > 0) {
      shieldTimerRef.current = window.setTimeout(() => {
        setPrivacyShieldReason(null);
      }, durationMs);
    }
  }, []);

  const enterFullscreen = useCallback(async (): Promise<boolean> => {
    try {
      const el = document.documentElement;
      if (!document.fullscreenElement) {
        await el.requestFullscreen({ navigationUI: 'hide' }).catch(() => el.requestFullscreen());
      }
      armedFullscreenRef.current = true;
      autoSubmittedRef.current = false;
      graceUntilRef.current = Date.now() + 1200;
      setIsFullscreen(Boolean(document.fullscreenElement));
      return Boolean(document.fullscreenElement);
    } catch {
      return false;
    }
  }, []);

  const exitFullscreenSafely = useCallback(async () => {
    armedFullscreenRef.current = false;
    if (document.fullscreenElement) {
      await document.exitFullscreen().catch(() => undefined);
    }
    setIsFullscreen(false);
  }, []);

  useEffect(() => {
    if (!isExamActive) {
      armedFullscreenRef.current = false;
      autoSubmittedRef.current = false;
      setPrivacyShieldReason(null);
      return;
    }

    if (document.fullscreenElement) {
      armedFullscreenRef.current = true;
      setIsFullscreen(true);
    }

    const triggerAutoSubmit = (
      reason: SubmissionReason,
      type: ViolationEvent['type'],
      message: string
    ) => {
      if (autoSubmittedRef.current) return;
      autoSubmittedRef.current = true;
      const event: ViolationEvent = {
        type,
        message,
        timestamp: Date.now(),
      };
      onViolationLogged(event);
      onAutoSubmit(reason, event);
    };

    const handleFullscreenChange = () => {
      const activeFs = Boolean(document.fullscreenElement);
      setIsFullscreen(activeFs);

      if (activeFs) {
        armedFullscreenRef.current = true;
        return;
      }

      if (armedFullscreenRef.current && !autoSubmittedRef.current) {
        activatePrivacyShield('Fullscreen exited - submitting exam...', 0);
        triggerAutoSubmit(
          'fullscreen_exit',
          'fullscreen_exit',
          'Student exited fullscreen mode during active examination.'
        );
      }
    };

    const handleVisibilityChange = () => {
      if (document.hidden && !autoSubmittedRef.current) {
        activatePrivacyShield('Tab / window hidden - protected content obscured', 0);
        const event: ViolationEvent = {
          type: 'tab_hidden',
          message: 'Browser tab lost visibility (tab switch or minimized).',
          timestamp: Date.now(),
        };
        onViolationLogged(event);

        if (strictWindowSwitch) {
          triggerAutoSubmit(
            'window_switch',
            'tab_hidden',
            'Tab switch or window minimization detected during exam.'
          );
        } else {
          flashWarning('Warning: Tab switching is prohibited and logged.');
        }
      }
    };

    const handleWindowBlur = () => {
      if (Date.now() < graceUntilRef.current) return;
      if (autoSubmittedRef.current) return;

      activatePrivacyShield('Window focus lost - protected content obscured', 2500);
      const event: ViolationEvent = {
        type: 'window_blur',
        message: 'Exam window lost focus (Alt+Tab or external window switch).',
        timestamp: Date.now(),
      };
      onViolationLogged(event);

      if (strictWindowSwitch) {
        triggerAutoSubmit(
          'window_switch',
          'window_blur',
          'Window focus lost (window switching detected during exam).'
        );
      } else {
        flashWarning('Warning: Window switching is prohibited and logged.');
      }
    };

    const handleWindowFocus = () => {
      if (!autoSubmittedRef.current && !document.hidden) {
        setPrivacyShieldReason(null);
      }
    };

    const handleKeyDownOrUp = (e: KeyboardEvent) => {
      const keyLower = e.key.toLowerCase();
      const isCtrlOrMeta = e.ctrlKey || e.metaKey;

      const isPrintScreen =
        e.key === 'PrintScreen' || e.code === 'PrintScreen' || e.keyCode === 44;

      const isMacScreenshot = e.metaKey && e.shiftKey && ['3', '4', '5'].includes(keyLower);
      const isWinSnipOrBrowserCapture =
        (e.metaKey || e.ctrlKey) && e.shiftKey && keyLower === 's';

      if (isPrintScreen || isMacScreenshot || isWinSnipOrBrowserCapture) {
        e.preventDefault();
        e.stopPropagation();

        // Best-effort clipboard overwrite to neutralize PrintScreen buffer
        if (navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard
            .writeText('Protected Examination - Screenshots Prohibited')
            .catch(() => undefined);
        }

        activatePrivacyShield('Screenshot attempt detected - screen obscured', 3000);
        const event: ViolationEvent = {
          type: 'screenshot_attempt',
          message: `Blocked screenshot shortcut (${e.key || e.code}).`,
          timestamp: Date.now(),
        };
        onViolationLogged(event);

        if (strictScreenshotBlock) {
          triggerAutoSubmit(
            'screenshot_attempt',
            'screenshot_attempt',
            `Screenshot attempt detected (${e.key || e.code}).`
          );
        } else {
          flashWarning('Screenshots are strictly disabled during the examination.');
        }
        return false;
      }

      // Block DevTools, Print, Save, View Source, Copy/Cut/Paste/SelectAll
      const isDevTools =
        e.key === 'F12' ||
        (isCtrlOrMeta && e.shiftKey && ['i', 'j', 'c', 'k'].includes(keyLower)) ||
        (e.metaKey && e.altKey && ['i', 'j', 'c'].includes(keyLower));

      const isBlockedBrowserShortcut =
        isCtrlOrMeta && ['p', 's', 'u', 'c', 'x', 'v', 'a'].includes(keyLower);

      if (isDevTools || isBlockedBrowserShortcut) {
        e.preventDefault();
        e.stopPropagation();
        const event: ViolationEvent = {
          type: isDevTools ? 'devtools_attempt' : 'copy_paste',
          message: `Blocked restricted shortcut (${isCtrlOrMeta ? 'Ctrl/Cmd+' : ''}${e.key}).`,
          timestamp: Date.now(),
        };
        onViolationLogged(event);
        flashWarning('Restricted keyboard shortcut blocked.');
        return false;
      }

      // Block Escape key hint (browsers still exit fullscreen natively on Esc, handled by fullscreenchange)
      if (e.key === 'Escape') {
        e.preventDefault();
      }
      return undefined;
    };

    const blockEvent = (type: ViolationEvent['type'], message: string) => (e: Event) => {
      e.preventDefault();
      e.stopPropagation();
      onViolationLogged({
        type,
        message,
        timestamp: Date.now(),
      });
      flashWarning(message);
    };

    const handleContextMenu = blockEvent(
      'context_menu',
      'Right-click context menu is disabled during the exam.'
    );
    const handleCopy = blockEvent(
      'copy_paste',
      'Copying exam content is disabled.'
    );
    const handleCut = blockEvent(
      'copy_paste',
      'Cutting exam content is disabled.'
    );
    const handlePaste = blockEvent(
      'copy_paste',
      'Pasting is disabled during the exam.'
    );
    const handleSelectStart = (e: Event) => {
      e.preventDefault();
    };
    const handleDragStart = (e: Event) => {
      e.preventDefault();
    };

    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      if (!autoSubmittedRef.current) {
        e.preventDefault();
        e.returnValue = '';
      }
    };

    document.addEventListener('fullscreenchange', handleFullscreenChange);
    document.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener('blur', handleWindowBlur);
    window.addEventListener('focus', handleWindowFocus);
    window.addEventListener('keydown', handleKeyDownOrUp, true);
    window.addEventListener('keyup', handleKeyDownOrUp, true);
    document.addEventListener('contextmenu', handleContextMenu, true);
    document.addEventListener('copy', handleCopy, true);
    document.addEventListener('cut', handleCut, true);
    document.addEventListener('paste', handlePaste, true);
    document.addEventListener('selectstart', handleSelectStart, true);
    document.addEventListener('dragstart', handleDragStart, true);
    window.addEventListener('beforeunload', handleBeforeUnload);

    return () => {
      document.removeEventListener('fullscreenchange', handleFullscreenChange);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('blur', handleWindowBlur);
      window.removeEventListener('focus', handleWindowFocus);
      window.removeEventListener('keydown', handleKeyDownOrUp, true);
      window.removeEventListener('keyup', handleKeyDownOrUp, true);
      document.removeEventListener('contextmenu', handleContextMenu, true);
      document.removeEventListener('copy', handleCopy, true);
      document.removeEventListener('cut', handleCut, true);
      document.removeEventListener('paste', handlePaste, true);
      document.removeEventListener('selectstart', handleSelectStart, true);
      document.removeEventListener('dragstart', handleDragStart, true);
      window.removeEventListener('beforeunload', handleBeforeUnload);
      if (shieldTimerRef.current) {
        window.clearTimeout(shieldTimerRef.current);
      }
    };
  }, [
    isExamActive,
    strictWindowSwitch,
    strictScreenshotBlock,
    activatePrivacyShield,
    flashWarning,
    onViolationLogged,
    onAutoSubmit,
  ]);

  return {
    isFullscreen,
    privacyShieldReason,
    warningBanner,
    enterFullscreen,
    exitFullscreenSafely,
  };
}

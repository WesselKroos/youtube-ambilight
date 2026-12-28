import { t } from './i18n';

export const getCanvas2DCrashTips = () => `\n\n${t('warning_crash_tips')}`;

export const getCanvasWebGLCrashTips = () =>
  `${getCanvas2DCrashTips()}\n\n${t('warning_crash_tips_webgl')}`;

const webGLWarningKeys = {
  restore: 'warning_webgl_restore_failed',
  '3 times restore': 'warning_webgl_restore_failed_3_times',
  change: 'warning_webgl_change_failed',
  create: 'warning_webgl_create_failed',
};

export const getWebGLWarning = (action = 'restore') =>
  `${t(webGLWarningKeys[action] ?? webGLWarningKeys.restore)}${getCanvasWebGLCrashTips()}`;

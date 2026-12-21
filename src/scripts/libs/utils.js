const getOS = () => {
  try {
    const list = [
      { match: 'window', name: 'Windows' },
      { match: 'mac', name: 'Mac' },
      { match: 'cros', name: 'Chrome+OS' },
      { match: 'ubuntu', name: 'Ubuntu+(Linux)' },
      { match: 'android', name: 'Android' },
      { match: 'ios', name: 'iOS' },
      { match: 'x11', name: 'Linux' },
    ];
    const ua = globalThis.navigator.userAgent;
    const os = list.find((os) => ua.toLowerCase().indexOf(os.match) >= 0);
    return os ? os.name : '';
  } catch {
    return null;
  }
};

const browsersUAList = [
  { ua: 'Firefox', name: 'Firefox' },
  { ua: 'OPR', name: 'Opera' },
  { ua: 'Edg', name: 'Edge' },
  { ua: 'Chrome', name: 'Chrome' },
  { ua: 'Safari', name: 'Safari' },
];

export const getBrowser = () => {
  try {
    const ua = globalThis.navigator.userAgent;
    const browser = browsersUAList.find(
      (browser) => ua.indexOf(browser.ua) >= 0
    );
    if (browser) return browser.name;

    // Safari Web Apps and WKWebView may omit the Safari UA token while still
    // using WebKit. Keep WebKit-specific rendering workarounds enabled there.
    if (
      ua.indexOf('AppleWebKit/') >= 0 &&
      globalThis.navigator.vendor === 'Apple Computer, Inc.'
    )
      return 'Safari';

    return '';
  } catch {
    return null;
  }
};

const getBrowserVersion = () => {
  try {
    const browserName = getBrowser();
    const ua = globalThis.navigator.userAgent;
    if (browserName === 'Safari') {
      const matches = ua.match(/Version\/([0-9.]+)/);
      return matches && matches.length === 2 ? matches[1] : ua;
    }
    const browserUA = browsersUAList.find(
      (browser) => browserName === browser.name
    ).ua;
    const matches = ua.match(`${browserUA}/([0-9.]+)`);
    return matches.length === 2 ? matches[1] : ua;
  } catch {
    return null;
  }
};

export const getVersion = () => {
  try {
    const api =
      typeof globalThis.browser !== 'undefined'
        ? globalThis.browser
        : globalThis.chrome;
    return (api?.runtime?.getManifest() || {}).version;
  } catch {
    return null;
  }
};

export const getFeedbackFormLink = (version) => {
  version = version || getVersion() || '';
  const os = getOS() || '';
  const browser = getBrowser() || '';
  const browserVersion = getBrowserVersion();
  return `https://docs.google.com/forms/d/e/1FAIpQLSe5lenJCbDFgJKwYuK_7U_s5wN3D78CEP5LYf2lghWwoE9IyA/viewform?usp=pp_url&entry.1590539866=${version}&entry.1676661118=${os}&entry.964326861=${browser}&entry.908541589=${browserVersion}`;
};

const privacyPolicyLinks = {
  Firefox:
    'https://addons.mozilla.org/firefox/addon/youtube-ambientlight/privacy/',
};
export const getPrivacyPolicyLink = () => {
  const browser = getBrowser();
  return (
    privacyPolicyLinks[browser] ||
    'https://github.com/WesselKroos/youtube-ambilight#privacy--security'
  );
};

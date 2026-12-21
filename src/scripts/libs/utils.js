export const uuidv4 = () => {
  return ([1e7] + -1e3 + -4e3 + -8e3 + -1e11).replace(/[018]/g, (c) =>
    (
      c ^
      (crypto.getRandomValues(new Uint8Array(1))[0] & (15 >> (c / 4)))
    ).toString(16),
  );
};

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

let browser;
export const getBrowser = () => {
  if (browser === undefined) {
    try {
      const ua = globalThis.navigator.userAgent;
      const _browser = browsersUAList.find(
        (browser) => ua.indexOf(browser.ua) >= 0,
      );
      if (_browser) {
        browser = _browser.name;
      } else if (
        ua.indexOf('AppleWebKit/') >= 0 &&
        globalThis.navigator.vendor === 'Apple Computer, Inc.'
      ) {
        // Safari Web Apps and WKWebView may omit the Safari UA token while
        // still using WebKit. Keep WebKit-specific workarounds enabled there.
        browser = 'Safari';
      } else {
        browser = '';
      }
    } catch {
      browser = null;
    }
  }
  return browser;
};

let browserVersion;
const getBrowserVersion = () => {
  if (browserVersion === undefined) {
    try {
      const browserName = getBrowser();
      const ua = globalThis.navigator.userAgent;
      let matches;
      if (browserName === 'Safari') {
        matches = ua.match(/Version\/([0-9.]+)/);
      } else {
        const browserUA = browsersUAList.find(
          (browser) => browserName === browser.name,
        ).ua;
        matches = ua.match(`${browserUA}/([0-9.]+)`);
      }
      browserVersion = matches?.length === 2 ? matches[1] : ua;
    } catch {
      browserVersion = null;
    }
  }
  return browserVersion;
};

export const getVersion = () => {
  try {
    const api = globalThis.browser || globalThis.chrome;
    return (api?.runtime?.getManifest() || {}).version;
  } catch {
    return null;
  }
};

export const getFeedbackFormLink = () => {
  const version = getVersion() || '';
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

/**
 * Qué navegador hay detrás de una conexión, por su User-Agent (sin HTTP: tiene tests). Para «En directo
 * ahora» del panel: los robots no cuentan como gente y, si un admin lo pide, se ve navegador y sistema.
 * Es orientativo: el User-Agent lo pone el cliente (Brave, por ejemplo, dice que es Chrome).
 */
export interface UserAgentInfo { browser: string | null; os: string | null; bot: boolean }

// «cubot» es una marca de móviles, no un robot
const BOT_RE = /(?<!cu)bot\b|(?<!cu)bot[/_-]|crawl|spider|slurp|headless|lighthouse|pagespeed|inspectiontool|phantomjs|puppeteer|playwright|selenium|facebookexternalhit|pingdom|uptime|^(?:curl|wget|python|node|undici|axios|go-http|java|okhttp)\b/i

/** En orden: casi todos dicen también «Chrome» y «Safari» */
const BROWSERS: [string, RegExp][] = [
    ["Instagram", /Instagram ([\d]+)/],
    ["Edge", /Edg(?:A|iOS)?\/(\d+)/],
    ["Opera", /(?:OPR|OPT)\/(\d+)/],
    ["Samsung Internet", /SamsungBrowser\/(\d+)/],
    ["Firefox", /(?:Firefox|FxiOS)\/(\d+)/],
    ["Chrome", /(?:Chrome|CriOS)\/(\d+)/],
    ["Safari", /Version\/(\d+(?:\.\d+)?).*Safari\//],
]
const SYSTEMS: [string, RegExp][] = [
    ["Android", /Android/],
    ["iPhone", /iPhone|iPod/],
    ["iPad", /iPad/],
    ["Windows", /Windows/],
    ["ChromeOS", /CrOS/],
    ["macOS", /Macintosh|Mac OS X/],
    ["Linux", /Linux/],
]

export function parseUserAgent(ua: string | undefined): UserAgentInfo {
    // Todos los navegadores mandan uno: sin él, es un programa
    if (!ua) return { browser: null, os: null, bot: true }
    let browser: string | null = null
    for (const [name, re] of BROWSERS) {
        const m = re.exec(ua)
        if (m) { browser = `${name} ${m[1]}`; break }
    }
    return { browser, os: SYSTEMS.find(([, re]) => re.test(ua))?.[0] ?? null, bot: BOT_RE.test(ua) }
}

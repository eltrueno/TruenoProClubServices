export type ClubId = "city" | "united";

export interface ClubSocials {
    twitch?: string;
    youtube?: string;
    twitter?: string;
    instagram?: string;
    tiktok?: string;
}

export interface ClubColors {
    primary: string;
    primaryContent: string;
    secondary: string;
    secondaryContent: string;
}

/** Fondos y texto de un tema (cualquier color CSS). Lo que no se indique sale de global.css */
export interface ClubThemeSurfaces {
    base100?: string;
    base200?: string;
    base300?: string;
    baseContent?: string;
}

export interface ClubData {
    id: ClubId;
    name: string;
    /** api del club: por defecto `/api` del propio dominio (Cloudflare lo enruta a su instancia).
     *  `PUBLIC_API_URL` lo sobreescribe (p. ej. en local). */
    apiUrl: string;
    /** Web pública del club. La usan las webs de los otros clubes para enlazarla (footer);
     *  la URL canónica del build actual sigue saliendo de PUBLIC_SITE_URL (siteUrl). */
    webUrl: string;
    logo: string;
    /** Escudo en pequeño (navbar, footer, favicon, marcadores). Para no bajar el grande (el de
     *  City pesa 111 KB) donde se ve a 40 px. Sin él se usa `logo` (p. ej. los SVG ya son ligeros) */
    logoSmall?: string;
    /** Escudo de un solo color (SVG): en el disco de la navbar va en blanco sobre el color
     *  principal en vez de a color sobre blanco (se pinta usando el SVG como máscara) */
    logoMono?: boolean;
    /** Imagen propia para las vistas previas de enlaces. Sin ella se genera /og.png
     *  en el build: el escudo sobre ogBackground (ver pages/og.png.ts) */
    ogImage?: string;
    /** Fondo (hex) de la imagen generada; por defecto, el color principal */
    ogBackground?: string;
    themeColor: string;
    colors: ClubColors;
    /** Fondo de la cabecera y la navbar: el color principal o el fondo del tema. Con "base" se
     *  añaden líneas del color del club (bajo la navbar y en los títulos) para no perder la marca */
    headerStyle: "primary" | "base";
    /** Fondos propios por tema; sin ellos, los de global.css */
    surfaces?: { light?: ClubThemeSurfaces; dark?: ClubThemeSurfaces };
    socials: ClubSocials;
    /** "Nuestra historia" de la portada: los pasos de la línea de tiempo (el último, "Hoy", lo pone la
     *  portada con los datos del club) y el objetivo. Sin ella no sale esa sección */
    story?: ClubStory;
}

export interface ClubStory {
    /** Pasos de la línea de tiempo: etiqueta corta (año, "Identidad"…), título y texto */
    steps: { kicker: string; title: string; text: string }[];
    /** El banner del objetivo, sobre la foto del estadio */
    goal: { kicker: string; title: string; text: string };
}

/** La historia de la portada: la misma en todos los clubes de la comunidad, con el nombre de cada uno */
const clubStory = (name: string): ClubStory => ({
    steps: [
        { kicker: "FIFA 22", title: `Nace el ${name}`, text: "Un club de Clubes Pro para la comunidad de Mr Casemuro, en directo desde el primer partido." },
        { kicker: "Identidad", title: "Wrexham AFC", text: "Elegimos al Wrexham y aquella mítica camiseta azul con el patrocinio de TikTok, que nos acompaña en cada directo." },
    ],
    goal: {
        kicker: "Próxima parada",
        title: "El estadio del Wrexham",
        text: "Queremos estar allí, en las gradas, y vivir desde dentro la magia del equipo que nos dio nuestra identidad. Este viaje no sería posible sin vosotros, que hacéis que el club siga vivo. ¿Lo conseguiremos? Estamos convencidos de que sí.",
    },
});

export interface ClubConfig extends ClubData {
    siteUrl: string;
    /** servicio de auth, común a todos los clubes */
    authUrl: string;
    /** web de la cuenta (login, ajustes, vincular jugador), común a todos los clubes */
    accountsUrl: string;
    /** Mercado de fichajes de la comunidad (apps/market-front) */
    marketUrl: string;
}

const clubs: Record<ClubId, ClubData> = {
    city: {
        id: "city",
        name: "Casemuro City",
        apiUrl: "/api",
        webUrl: "https://city.casemuro.stream",
        logo: "/club/city/logo.webp",
        logoSmall: "/club/city/logo-sm.webp",
        themeColor: "#C80D0D",
        colors: {
            primary: "#c80d0d",
            primaryContent: "#ffffff",
            secondary: "#0037ff",
            secondaryContent: "#ffffff",
        },
        headerStyle: "primary",
        story: clubStory("Casemuro City"),
        socials: {
            twitch: "https://www.twitch.tv/mr_casemuro",
            youtube: "https://www.youtube.com/channel/UC33K1p2-9FwNclOSbQHFSpA/featured",
            twitter: "https://twitter.com/Mr_Casemuro",
            instagram: "https://www.instagram.com/mr.casemuro",
            tiktok: "https://www.tiktok.com/@mr.casemuro",
        },
    },
    united: {
        id: "united",
        name: "Casemuro United",
        apiUrl: "/api",
        webUrl: "https://united.casemuro.stream",
        // Escudo de un solo color (SVG) con el granate del club
        logo: "/club/united/logo.svg",
        logoMono: true,
        // Fondo de la navbar en el tema oscuro (base-100 de DaisyUI)
        ogBackground: "#1d232a",
        themeColor: "#B90A34",
        colors: {
            primary: "#b90a34",
            primaryContent: "#ffffff",
            secondary: "#b90a34",
            secondaryContent: "#ffffff",
        },
        headerStyle: "base",
        surfaces: {
            // Marfil de la tercera equipación (Wrexham 26/27): mismos saltos de luminosidad
            // que el tema claro por defecto, con tono cálido. El oscuro se queda como está.
            light: {
                base100: "oklch(98.5% 0.012 90)",
                base200: "oklch(95% 0.02 88)",
                base300: "oklch(90% 0.028 86)",
                baseContent: "oklch(24% 0.012 60)",
            },
        },
        story: clubStory("Casemuro United"),
        socials: {
            twitch: "https://www.twitch.tv/mr_casemuro",
            youtube: "https://www.youtube.com/channel/UC33K1p2-9FwNclOSbQHFSpA/featured",
            twitter: "https://twitter.com/Mr_Casemuro",
            instagram: "https://www.instagram.com/mr.casemuro",
            tiktok: "https://www.tiktok.com/@mr.casemuro",
        },
    },
};

const clubId = (import.meta.env.PUBLIC_CLUB || "city") as ClubId;

if (!clubId || !(clubId in clubs)) {
    throw new Error(`Invalid or missing PUBLIC_CLUB: '${clubId}'. Must be 'city' or 'united'.`);
}

// siteUrl deriva exclusivamente de PUBLIC_SITE_URL para evitar dos fuentes de verdad
const rawSiteUrl = import.meta.env.PUBLIC_SITE_URL || "";
const siteUrl = rawSiteUrl.replace(/\/+$/, "");

const stripSlash = (url: string) => url.replace(/\/+$/, "");

export const CLUB: ClubConfig = {
    ...clubs[clubId],
    siteUrl,
    // Las env mandan sobre los valores del club (útil en local y para entornos de prueba)
    apiUrl: stripSlash(import.meta.env.PUBLIC_API_URL || clubs[clubId].apiUrl),
    authUrl: stripSlash(import.meta.env.PUBLIC_AUTH_URL || "https://auth.casemuro.stream"),
    accountsUrl: stripSlash(import.meta.env.PUBLIC_ACCOUNTS_URL || "https://accounts.casemuro.stream"),
    marketUrl: stripSlash(import.meta.env.PUBLIC_MARKET_URL || "https://mercado.casemuro.stream"),
};

/** Todos los clubes de la comunidad, siempre en el mismo orden (el del selector de la navbar) */
export const ALL_CLUBS: ClubData[] = Object.values(clubs);

/** Los demás clubes de la comunidad, para que cada web enlace a las otras */
export const OTHER_CLUBS: ClubData[] = ALL_CLUBS.filter((c) => c.id !== clubId);
/** El de la comunidad que se llama así (EA lo da en mayúsculas); undefined si es un rival */
export const clubNamed = (name: string): ClubData | undefined => ALL_CLUBS.find((c) => c.name.toLowerCase() === name.trim().toLowerCase())
/** El escudo en pequeño si lo hay (ver `logoSmall`) */
export const smallLogo = (club: Pick<ClubData, "logo" | "logoSmall">) => club.logoSmall ?? club.logo

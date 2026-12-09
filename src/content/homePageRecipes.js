// Curated home page inspirations and real Concierge internal routes for custom
// Home launchers. Personalization may craft fresh ideas or rank these recipes.
export const CONCIERGE_HOME_MENU_ROUTES = [
    {
        label: "Chats",
        path: "/chat",
        description: "Talk with your AI assistants",
    },
    {
        label: "Assistants",
        path: "/assistants",
        description: "Manage personal and specialist assistants",
    },
    {
        label: "Automations",
        path: "/automations",
        description: "Scheduled tasks and AI workflows",
    },
    {
        label: "Write",
        path: "/write",
        description: "Long-form writing and editing studio",
    },
    {
        label: "Translate",
        path: "/translate",
        description: "Bilingual and multilingual translation",
    },
    {
        label: "Transcribe",
        path: "/video",
        description: "Audio and video transcription",
    },
    {
        label: "Media",
        path: "/media",
        description: "Generate images, video, audio, and music",
    },
    {
        label: "Files",
        path: "/files",
        description: "Your workspace and uploaded files",
    },
    {
        label: "Applets",
        path: "/workspaces",
        description: "Build and browse interactive applets",
    },
    {
        label: "Apps",
        path: "/apps",
        description: "Discover installed and store apps",
    },
];

export const HOME_PAGE_RECIPES = [
    {
        id: "starfield",
        prompt: "An interactive starfield launcher where glowing planets and nebulae open my Concierge spaces and favorite apps",
    },
    {
        id: "studio",
        prompt: "A calm morning studio with an ambient animated sky, quick portals into Concierge, and an on-demand briefing from my agent",
    },
    {
        id: "images",
        prompt: "A visual dreamboard studio to generate, remix, and collect AI artwork with style and palette controls",
    },
    {
        id: "research",
        prompt: "A sleek research cockpit where I explore any topic with my agent and pin cited discoveries",
    },
    {
        id: "pitches",
        prompt: "A tactile story-pitch constellation where ideas drift into clusters with draggable priorities and notes",
    },
    {
        id: "zen",
        prompt: "A tranquil focus desk with a breathing timer, scratchpad, and one-click doors into Chat, Write, and Media",
    },
    {
        id: "headlines",
        prompt: "A kinetic headline lab to compare angles, clarity, tone, and Arabic/English framing side by side",
    },
    {
        id: "interview",
        prompt: "An editorial quote studio that turns any pasted transcript into highlights and follow-up questions",
    },
    {
        id: "translation",
        prompt: "A bilingual Arabic and English side-by-side writing and translation desk with tone controls",
    },
    {
        id: "csv",
        prompt: "Explore an uploaded audience CSV with filters, totals, and charts",
    },
    {
        id: "rundown",
        prompt: "Plan a story rundown with manually entered deadlines and assignments",
    },
];

export function selectHomePageRecipes(ids, limit = 4) {
    const ranked = Array.isArray(ids)
        ? ids
              .map((id) => HOME_PAGE_RECIPES.find((recipe) => recipe.id === id))
              .filter(Boolean)
        : [];
    return [...new Set([...ranked, ...HOME_PAGE_RECIPES])].slice(0, limit);
}

export const APPLET_IDEA_RECIPES = [
    {
        id: "dreamboard",
        prompt: "A tactile visual dreamboard studio where I generate, remix, and arrange AI artwork with color palettes",
    },
    {
        id: "research-desk",
        prompt: "An interactive research workbench to explore topics with my agent, compare angles, and pin cited notes",
    },
    {
        id: "sound-garden",
        prompt: "An ambient generative soundscape and visual synthesizer with glowing interactive nodes and focus timers",
    },
    {
        id: "headline-lab",
        prompt: "A kinetic headline and framing lab that compares Arabic and English angles, tone, and clarity side by side",
    },
    {
        id: "story-map",
        prompt: "An interactive visual timeline and constellation board for mapping events, quotes, and characters",
    },
    {
        id: "csv-lens",
        prompt: "A sleek drag-and-drop dataset explorer that turns any CSV into interactive charts, filters, and key takeaways",
    },
    {
        id: "transcript-studio",
        prompt: "A media transcription and highlight studio that pulls key quotes and follow-up questions from recordings",
    },
    {
        id: "bilingual-craft",
        prompt: "A side-by-side Arabic and English creative drafting desk with instant tone, rhythm, and glossary controls",
    },
];

export function selectAppletIdeaRecipes(ids, limit = 4) {
    const ranked = Array.isArray(ids)
        ? ids
              .map((id) =>
                  APPLET_IDEA_RECIPES.find((recipe) => recipe.id === id),
              )
              .filter(Boolean)
        : [];
    return [...new Set([...ranked, ...APPLET_IDEA_RECIPES])].slice(0, limit);
}

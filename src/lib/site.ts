/** Address used in links sent to other people. Inside the iPhone app location.origin is not a web address. */
export const siteUrl = () => (import.meta.env.VITE_SITE_URL as string | undefined)?.replace(/\/+$/, '') || location.origin

/** The domain in payment names, as in `acme*ekman.namite.xyz`. */
export const NAME_DOMAIN = new URL(process.env.NEXT_PUBLIC_SITE_URL || "https://ekman.namite.xyz").host;

export const paymentName = (name: string) => `${name}*${NAME_DOMAIN}`;

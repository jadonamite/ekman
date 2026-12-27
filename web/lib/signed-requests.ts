/** The texts an owner signs. They must match the service's (scripts/lib/proof.mjs) exactly. */
export const alertsMessage = (treasury: string, email: string, at: number) => `Ekman: send alerts for ${treasury} to ${email} at ${at}`;

export const nameMessage = (treasury: string, name: string, at: number) => `Ekman: name ${treasury} ${name} at ${at}`;

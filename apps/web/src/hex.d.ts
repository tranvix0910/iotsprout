/** Intel HEX firmware, imported as text (see turbopack rules in next.config.ts). */
declare module "*.hex" {
  const text: string;
  export default text;
}

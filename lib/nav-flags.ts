// Which optional parts of School Life a school has switched on. Plain data, so both server and browser code can use it.
export type NavFlags = {
  /** Houses are shown (otherwise grades compete instead). */
  houses: boolean;
  looped: boolean;
  newspaper: boolean;
  wrapped: boolean;
  yearbook: boolean;
};

// What a signed-out visitor, or a school with no settings row yet, sees: today's Loop.
export const DEFAULT_FLAGS: NavFlags = { houses: true, looped: false, newspaper: false, wrapped: false, yearbook: false };

// Features that exist in the app today. A switch in the database does nothing until its feature is built and listed
// here, so a school can never turn on a menu item that leads nowhere. Flip each one when its stage ships.
export const BUILT: Record<"looped" | "newspaper" | "wrapped" | "yearbook", boolean> = {
  looped: false,
  newspaper: false,
  wrapped: false,
  yearbook: false,
};

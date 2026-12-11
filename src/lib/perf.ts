/** Phones and tablets get a lighter renderer and touch-friendly scrolling. Only call on the client. */
export const isTouch = () => typeof window !== "undefined" && typeof matchMedia === "function" && (matchMedia("(pointer: coarse)").matches || window.innerWidth < 760);

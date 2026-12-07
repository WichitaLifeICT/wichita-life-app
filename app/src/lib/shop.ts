/** The Wichita Life shop (Shopify's site; Explore's shop row lists its products). */
export const SHOP_URL = 'https://wichitalifeshop.myshopify.com/';

/** A product's page in the shop, from its handle (e.g. "cityscape-wichita-custom-puzzle"). */
export const shopProductUrl = (handle: string) => `${SHOP_URL}products/${encodeURIComponent(handle)}`;

/** Product handles are lowercase words and dashes; anything else opens the whole shop. */
export const isShopHandle = (handle: string | undefined): handle is string => !!handle && /^[a-z0-9-]{1,120}$/.test(handle);

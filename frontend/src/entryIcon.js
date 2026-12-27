// Where the icon of a saved password comes from: its site, or its name when it has no site.
import { isBrandIcon, suggestCategoryIcon } from './categoryIcons.js';

const SERVICES = [
  [/\bnetflix\b/, 'netflix.com'], [/\bspotify\b/, 'spotify.com'], [/\byoutube\b/, 'youtube.com'], [/\bgmail\b/, 'mail.google.com'],
  [/^google( account| conta)?$|^conta google$/, 'google.com'], [/\bgithub\b/, 'github.com'], [/\bdiscord\b/, 'discord.com'],
  [/\bfacebook\b/, 'facebook.com'], [/\binstagram\b/, 'instagram.com'], [/\bwhatsapp\b/, 'whatsapp.com'], [/\blinkedin\b/, 'linkedin.com'],
  [/\btiktok\b/, 'tiktok.com'], [/\breddit\b/, 'reddit.com'], [/\btwitch\b/, 'twitch.tv'], [/\bprime video\b/, 'primevideo.com'],
  [/\bamazon\b/, 'amazon.com'], [/\bpaypal\b/, 'paypal.com'], [/\brevolut\b/, 'revolut.com'], [/\bdropbox\b/, 'dropbox.com'],
  [/\b(outlook|hotmail)\b/, 'outlook.live.com'], [/\bsteam\b/, 'steampowered.com'], [/\bepic games\b/, 'epicgames.com'],
  [/\bdisney\b/, 'disneyplus.com'], [/\bhbo\b/, 'hbomax.com'], [/\bairbnb\b/, 'airbnb.com'], [/\bbooking\b/, 'booking.com'],
  [/\buber\b/, 'uber.com'], [/\bchatgpt\b|\bopenai\b/, 'chatgpt.com'], [/\bclaude\b/, 'claude.ai'], [/\bunraid\b/, 'unraid.net'],
  [/\bcloudflare\b/, 'cloudflare.com'], [/\bolx\b/, 'olx.pt'], [/\bvinted\b/, 'vinted.pt'], [/\bworten\b/, 'worten.pt'], [/\bfnac\b/, 'fnac.pt'],
  [/\bcontinente\b/, 'continente.pt'], [/\bpingo doce\b/, 'pingodoce.pt'], [/\bikea\b/, 'ikea.com'], [/\bvia verde\b/, 'viaverde.pt'],
  [/\bedp\b/, 'edp.pt'], [/\bvodafone\b/, 'vodafone.pt'], [/\bmb ?way\b/, 'mbway.pt'], [/\bactivobank\b/, 'activobank.pt'],
  [/\bmillennium\b/, 'millenniumbcp.pt'], [/\bsantander\b/, 'santander.pt'], [/\bbpi\b/, 'bancobpi.pt'], [/\bcaixa geral\b|\bcgd\b/, 'cgd.pt'],
  [/\bnovo ?banco\b/, 'novobanco.pt'], [/\bmoey\b/, 'moey.pt'], [/\buniverso\b/, 'universo.pt'], [/\bmeo\b/, 'meo.pt'],
  [/\btuya\b|\bsmart life\b/, 'tuya.com'], [/\bblueticket\b/, 'blueticket.pt'], [/\bskrill\b/, 'skrill.com'], [/\bintelcia\b/, 'intelcia.com'], [/\bsap\b/, 'sap.com'], [/\bapple\b|\bicloud\b/, 'apple.com'], [/\bmicrosoft\b/, 'microsoft.com'], [/\bsamsung\b/, 'samsung.com'],
  [/\bplay ?station\b|\bpsn\b/, 'playstation.com'], [/\bseguranca social\b/, 'seg-social.pt'], [/\bportal das financas\b/, 'portaldasfinancas.gov.pt'],
];

const plainText = (text) => String(text || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();

// Host to ask an icon for. Only a known service's address is derived from the name, so names never leave the app.
export const getIconHost = (url, title) => {
  const address = String(url || '').trim();
  // Chrome and Bitwarden save apps as "android://...@com.netflix.mediaclient/" or "androidapp://com.netflix.mediaclient".
  const androidId = address.match(/^android(?:app)?:\/\/(?:[^@/]*@)?([a-z0-9_.]+)/i)?.[1].toLowerCase().split('.');
  if (androidId?.length > 1) {
    const shared = androidId.length > 2 && androidId[0].length === 2 && /^(com|co|gov|org)$/.test(androidId[1]);
    return androidId.slice(0, shared ? 3 : 2).reverse().join('.');
  }
  if (address) {
    try {
      const host = new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(address) ? address : `https://${address}`).hostname.toLowerCase();
      if (host.includes('.')) return host;
    } catch { /* Not an address; go by the name. */ }
  }
  const name = plainText(title);
  return SERVICES.find(([pattern]) => pattern.test(name))?.[1] || '';
};

// Sites whose own pictures are not the brand's logo: Samsung's are a blue "S" or the SmartThings app.
export const getFixedBrand = (host) => (/(^|\.)samsung\.com$/.test(host) ? 'samsung' : '');

// Logo shipped with the app for a known brand, which needs no network.
export const getBrandKey = (title) => {
  const key = suggestCategoryIcon(title);
  return isBrandIcon(key) ? key : '';
};

const MAX_CHOSEN_LENGTH = 40000;

export const isChosenIcon = (icon) => typeof icon === 'string' && icon.length <= MAX_CHOSEN_LENGTH && /^data:image\/(png|webp|jpeg);base64,[a-z0-9+/=]+$/i.test(icon);

// Turns a picture from the device into a small square icon, kept inside the encrypted entry.
export const readIconFile = async (file) => {
  const address = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = address;
    await image.decode();
    const width = image.naturalWidth || 192;
    const height = image.naturalHeight || 192;
    for (const size of [192, 144, 96, 64]) {
      const canvas = document.createElement('canvas');
      canvas.width = size;
      canvas.height = size;
      const scale = size / Math.max(width, height);
      const context = canvas.getContext('2d');
      context.imageSmoothingQuality = 'high';
      context.drawImage(image, (size - width * scale) / 2, (size - height * scale) / 2, width * scale, height * scale);
      const icon = canvas.toDataURL('image/webp', 0.9); // Browsers without WebP give a PNG.
      if (isChosenIcon(icon)) return icon;
    }
    throw new Error('Picture too large');
  } finally {
    URL.revokeObjectURL(address);
  }
};

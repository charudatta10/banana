export const hex = data => Array.from(new Uint8Array(data), n => n.toString(16).padStart(2, '0')).join('')
export async function digest(data) {
  return hex(await crypto.subtle.digest('SHA-256', data))
}

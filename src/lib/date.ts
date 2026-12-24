/** YYYY-MM-DD in the device's own time zone. toISOString() gives the UTC day, which is yesterday early in the morning in India. */
export const localDate = (d = new Date()) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`

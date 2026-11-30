// Utility function to format dates without timezone conversion
export const formatShowDate = (dateString: string | null | undefined): string => {
  if (!dateString) return 'Date TBD';
  
  // A plain 'YYYY-MM-DD' is a calendar date: build it in local time so it doesn't shift a day
  const plain = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateString);
  const date = plain ? new Date(+plain[1], +plain[2] - 1, +plain[3]) : new Date(dateString);
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  
  // Return in MM/DD/YYYY format
  return `${month}/${day}/${year}`;
};

// Alternative: Parse as UTC and display in local format
export const formatShowDateUTC = (dateString: string | null | undefined): string => {
  if (!dateString) return 'Date TBD';
  
  // Add 'T00:00:00Z' if the date string doesn't include time
  const utcDateString = dateString.includes('T') ? dateString : `${dateString}T00:00:00Z`;
  const date = new Date(utcDateString);
  
  // Use UTC methods to get the date components
  const year = date.getUTCFullYear();
  const month = String(date.getUTCMonth() + 1).padStart(2, '0');
  const day = String(date.getUTCDate()).padStart(2, '0');
  
  // Return in MM/DD/YYYY format
  return `${month}/${day}/${year}`;
};
// '19:30:00' -> '7:30 PM'
export const formatShowTime = (timeString: string | null | undefined): string => {
  const m = /^(\d{1,2}):(\d{2})/.exec(timeString || '');
  if (!m) return '';
  const h = +m[1];
  return `${h % 12 || 12}:${m[2]} ${h < 12 ? 'AM' : 'PM'}`;
};

// 'Sat, Dec 19 · 7:30 PM' for a show row
export const formatShowWhen = (date: string | null | undefined, time?: string | null): string => {
  const plain = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date || '');
  if (!plain) return 'Date TBD';
  const d = new Date(+plain[1], +plain[2] - 1, +plain[3]);
  const day = d.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
  const t = formatShowTime(time);
  return t ? `${day} · ${t}` : day;
};

// Headliner name for a show row (first act on the bill), falling back to the venue
export const showHeadliner = (show: any): string => {
  const members = Array.isArray(show?.show_members) ? show.show_members : [];
  const head = members.find((m: any) => m.show_member_position === 'headliner') || members[0];
  const web = Array.isArray(show?.web_shows) ? show.web_shows[0] : show?.web_shows;
  return web?.headliner || head?.show_member_name || 'Show';
};

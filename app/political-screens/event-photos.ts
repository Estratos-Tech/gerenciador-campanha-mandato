export type PoliticalEventPhoto = {
  id: string;
  eventId: string;
  eventTitle: string;
  eventDate: string;
  eventPlace: string;
  eventDescription: string;
  /** C08 event-registration identities; never a verified political-directory identity. */
  registrationIds?: string[];
  /** Legacy local preview link retained for previously saved mock galleries. */
  personId?: string;
  fileName: string;
  dataUrl: string;
};

const storageKey = 'mandato-political-event-photos';
export function readPoliticalEventPhotos(): PoliticalEventPhoto[] {
  try {
    const saved = sessionStorage.getItem(storageKey);
    return saved ? JSON.parse(saved) as PoliticalEventPhoto[] : [];
  } catch { return []; }
}
export function writePoliticalEventPhotos(photos: PoliticalEventPhoto[]) {
  try { sessionStorage.setItem(storageKey, JSON.stringify(photos)); return true; }
  catch { return false; }
}

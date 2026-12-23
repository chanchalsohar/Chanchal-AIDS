export const CATEGORIES = [
  'Electronics',
  'ID Card',
  'Keys',
  'Wallet',
  'Books',
  'Clothing',
  'Bag',
  'Other',
] as const;

export const LOCATIONS = [
  'Main Library',
  'Canteen',
  'Academic Block',
  'Auditorium',
  'Parking Area',
  'Main Gate',
  'Hostel',
  'Sports Ground',
  'Other',
] as const;

export type Category = (typeof CATEGORIES)[number];
export type LocationName = (typeof LOCATIONS)[number];
export type ItemType = 'lost' | 'found';
export type ItemStatus = 'open' | 'returned' | 'hidden';
export type HoldingType = 'with_me' | 'submitted' | '';

export const ITEM_COLUMNS = [
  'id',
  'type',
  'title',
  'category',
  'description',
  'location',
  'date',
  'name',
  'email',
  'phone',
  'holding',
  'place',
  'department',
  'photo',
  'status',
  'createdAt',
  'studentId',
  'pin',
  'likedBy',
  'flags',
] as const;

export const COMMENT_COLUMNS = [
  'id',
  'itemId',
  'name',
  'text',
  'createdAt',
  'studentId',
] as const;

export interface ItemComment {
  id: string;
  name: string;
  text: string;
  createdAt: string;
  studentId?: string;
}

export interface Item {
  id: string;
  type: ItemType;
  title: string;
  category: string;
  description: string;
  location: string;
  date: string;
  name: string;
  email: string;
  phone: string;
  holding: HoldingType;
  place: string;
  department: string;
  photo: string;
  status: ItemStatus;
  createdAt: string;
  likes: number;
  liked: boolean;
  comments: ItemComment[];
  // Present in Admin views only
  studentId?: string;
  flags?: number;
}

export interface CreateItemPayload {
  code?: string;
  type: ItemType;
  title: string;
  category: string;
  description: string;
  location: string;
  date: string;
  name: string;
  email: string;
  phone: string;
  pin: string;
  image: string; // base64 JPEG without data prefix
  holding?: 'with_me' | 'submitted';
  place?: string;
  department?: string;
}

export interface ApiResponse<T = unknown> {
  ok: boolean;
  error?: string;
  items?: Item[];
  isAdmin?: boolean;
  data?: T;
}

export interface ChatSpace {
  name: string; // e.g. spaces/AAAA...
  displayName: string;
  spaceType?: string;
  type?: string;
}

export interface DrivePhotoFile {
  id: string;
  name: string;
  mimeType: string;
  createdTime?: string;
  size?: string;
  webViewLink?: string;
  thumbnailLink?: string;
}

export interface ConnectedSheetInfo {
  spreadsheetId: string;
  title: string;
  url: string;
}

export type AuthMode = 'workspace' | 'script';

export type ActiveView = 'home' | 'returned' | 'workspace' | 'admin';

export interface ToastMessage {
  id: string;
  type: 'success' | 'error' | 'info';
  text: string;
}

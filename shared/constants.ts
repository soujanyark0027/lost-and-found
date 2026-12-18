export const ITEM_CATEGORIES = [
  'Electronics',
  'Wallet & Cards',
  'Keys & ID',
  'Bags & Backpacks',
  'Books & Stationery',
  'Eyewear & Accessories',
  'Clothing',
  'Sports & Equipment',
  'Other',
] as const;

export type ItemCategory = (typeof ITEM_CATEGORIES)[number];

export const CAMPUS_LOCATIONS = [
  'Main Library',
  'Student Union',
  'Science & Engineering Block',
  'Central Cafeteria',
  'Lecture Hall Complex',
  'Sports Complex & Gym',
  'Computer Center',
  'North Residence Hall',
  'South Residence Hall',
  'Campus Shuttle Stop',
  'Auditorium',
  'Other Campus Area',
] as const;

export type CampusLocation = (typeof CAMPUS_LOCATIONS)[number];

export const ITEM_STATUSES = [
  'PENDING',
  'MATCH_FOUND',
  'VERIFICATION_PENDING',
  'UNDER_ADMIN_REVIEW',
  'VERIFIED',
  'REJECTED',
  'RETURNED',
  'CLOSED',
  'EXPIRED',
  'FLAGGED',
] as const;

export type ItemStatus = (typeof ITEM_STATUSES)[number];

export const REPORT_TYPES = ['LOST', 'FOUND'] as const;
export type ReportType = (typeof REPORT_TYPES)[number];

export const USER_ROLES = ['STUDENT', 'ADMIN'] as const;
export type UserRole = (typeof USER_ROLES)[number];

export const CONFIDENCE_BANDS = ['HIGH', 'MEDIUM', 'LOW'] as const;
export type ConfidenceBand = (typeof CONFIDENCE_BANDS)[number];

export const STATUS_DISPLAY_LABELS: Record<string, string> = {
  PENDING: 'Pending',
  MATCH_FOUND: 'Match Found',
  VERIFICATION_PENDING: 'Verification Pending',
  UNDER_ADMIN_REVIEW: 'Under Admin Review',
  VERIFIED: 'Verified',
  REJECTED: 'Rejected',
  RETURNED: 'Returned',
  CLOSED: 'Closed',
  EXPIRED: 'Expired',
  FLAGGED: 'Flagged for Review',
};

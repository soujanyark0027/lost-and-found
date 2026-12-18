export interface AuthUser {
  id: string;
  name: string;
  email: string;
  studentId?: string;
  department?: string;
  role: 'STUDENT' | 'ADMIN';
  emailVerified: boolean;
  accountStatus?: 'ACTIVE' | 'SUSPENDED';
  createdAt?: string;
  lastLoginAt?: string;
}

export interface HealthStatus {
  status: string;
  services: {
    database: { configured: boolean; connected: boolean; mode?: 'mongodb-atlas' | 'local-sqlite' };
    geminiVision: { configured: boolean };
    emailDelivery: { configured: boolean };
    imageStorage: { provider: string };
    adminBootstrap: {
      adminExists: boolean;
      envConfigured: boolean;
      needsInitialSetup: boolean;
    };
  };
}

export interface StudentDashboardStats {
  totalReports: number;
  lostReports: number;
  foundReports: number;
  potentialMatches: number;
  pendingNotifications: number;
  resolvedReports: number;
}

export interface ReportSummary {
  id: string;
  reportType: 'LOST' | 'FOUND';
  itemName: string;
  category: string;
  description: string;
  colour: string;
  location: string;
  date: string;
  approximateTime?: string;
  hasImage: boolean;
  imageMetadata?: {
    analyzed: boolean;
    objectType?: string;
    primaryColors?: string[];
    brandOrModelHints?: string;
    material?: string;
  };
  privateDistinguishingFeatures?: string;
  status: string;
  expiresAt?: string;
  createdAt: string;
  updatedAt?: string;
}

export interface NotificationItem {
  id: string;
  matchId: string;
  title: string;
  message: string;
  isRead: boolean;
  createdAt: string;
}

export interface ParticipantMatch {
  id: string;
  ownRole: 'LOST_REPORTER' | 'FOUND_REPORTER';
  ownReport: {
    id: string;
    reportType: 'LOST' | 'FOUND';
    itemName: string;
    category: string;
    colour: string;
    location: string;
    date: string;
    status: string;
  } | null;
  similarityScore: number;
  confidenceBand: 'HIGH' | 'MEDIUM' | 'LOW';
  matchHighlights: string[];
  matchStatus: string;
  studentResponses: {
    ownResponse: { status: 'PENDING' | 'ACCEPTED' | 'DECLINED'; respondedAt?: string };
    otherPartyResponded: boolean;
    otherPartyStatus: 'PENDING' | 'ACCEPTED' | 'DECLINED';
  };
  claim: {
    claimStatus: string;
    updatedAt: string;
    adminNotes?: string;
  } | null;
  adminDecision: {
    decision: 'PENDING' | 'APPROVED' | 'REJECTED' | 'RETURNED';
    reason?: string;
    decidedAt?: string;
  };
  createdAt: string;
  updatedAt: string;
}

export interface PaginationInfo {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

export interface AdminStats {
  totalStudents: number;
  totalLostReports: number;
  totalFoundReports: number;
  totalMatches: number;
  pendingVerifications: number;
  verifiedClaims: number;
  returnedItems: number;
  openAbuseReports: number;
}

export interface AdminReportSummary {
  id: string;
  reportType: 'LOST' | 'FOUND';
  itemName: string;
  category: string;
  colour: string;
  location: string;
  date: string;
  status: string;
  hasImage: boolean;
  flagReason?: string;
  reporter: {
    id: string;
    name: string;
    email: string;
    studentId?: string;
  } | null;
  createdAt: string;
}

export interface AdminReportDetail extends AdminReportSummary {
  description: string;
  approximateTime?: string;
  imageUrl?: string | null;
  privateDistinguishingFeatures?: string;
  imageMetadata?: {
    analyzed: boolean;
    objectType?: string;
    primaryColors?: string[];
    brandOrModelHints?: string;
    material?: string;
    distinctiveVisualPatterns?: string;
  };
}

export interface AdminMatchSummary {
  id: string;
  similarityScore: number;
  confidenceBand: 'HIGH' | 'MEDIUM' | 'LOW';
  scoreBreakdown: {
    nameAndCategory: number;
    description: number;
    colour: number;
    location: number;
    dateTime: number;
    imageAttributes: number | null;
  };
  matchStatus: string;
  studentResponses: {
    lostReporter: { status: string; respondedAt?: string };
    foundReporter: { status: string; respondedAt?: string };
  };
  adminDecision: {
    decision: string;
    reason?: string;
    decidedAt?: string;
  };
  lostReport: {
    id: string;
    itemName: string;
    category: string;
    colour: string;
    location: string;
    date: string;
    reporterName?: string;
  } | null;
  foundReport: {
    id: string;
    itemName: string;
    category: string;
    colour: string;
    location: string;
    date: string;
    reporterName?: string;
  } | null;
  claimSummary: {
    claimStatus: string;
    verificationComparisonScore: number;
  } | null;
  createdAt: string;
}

export interface AdminMatchDetail {
  id: string;
  similarityScore: number;
  confidenceBand: 'HIGH' | 'MEDIUM' | 'LOW';
  scoreBreakdown: {
    nameAndCategory: number;
    description: number;
    colour: number;
    location: number;
    dateTime: number;
    imageAttributes: number | null;
  };
  matchHighlights: string[];
  matchStatus: string;
  studentResponses: {
    lostReporter: { status: string; respondedAt?: string };
    foundReporter: { status: string; respondedAt?: string };
  };
  adminDecision: {
    decision: string;
    reason?: string;
    decidedAt?: string;
  };
  lostUser: {
    name: string;
    email: string;
    studentId?: string;
    falseClaimCount?: number;
    accountStatus?: string;
  } | null;
  foundUser: {
    name: string;
    email: string;
    studentId?: string;
    accountStatus?: string;
  } | null;
  lostReport: AdminReportDetail | null;
  foundReport: AdminReportDetail | null;
  claim: {
    id: string;
    claimStatus: string;
    verificationResponse: string;
    finderAdditionalNote?: string;
    verificationComparisonScore: number;
    adminNotes?: string;
    reviewedAt?: string;
  } | null;
}

export interface AdminUserItem {
  id: string;
  name: string;
  email: string;
  studentId?: string;
  department?: string;
  emailVerified: boolean;
  accountStatus: 'ACTIVE' | 'SUSPENDED';
  falseClaimCount: number;
  createdAt: string;
  lastLoginAt?: string;
}

export interface AbuseReportItem {
  id: string;
  reporter: { name: string; email: string } | null;
  matchId: string | null;
  reason: string;
  details: string;
  status: 'OPEN' | 'REVIEWED' | 'DISMISSED';
  adminResolutionNotes?: string;
  createdAt: string;
}

export interface AuditLogItem {
  id: string;
  actor: { name: string; email: string; role: string } | null;
  actorRole: string;
  action: string;
  targetType: string;
  targetId: string;
  timestamp: string;
  metadata?: Record<string, unknown>;
}

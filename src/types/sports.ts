export type RoleSelection = 'ไม่ลง' | 'ตัวจริง' | 'สำรอง';
export type ActiveRole = 'ตัวจริง' | 'สำรอง';
export type Gender = 'ชาย' | 'หญิง';
export type SubstituteWillingness = 'ใช่' | 'ไม่ใช่';

export interface RosterPerson {
  name: string;
  gender: Gender | string;
}

export interface SportConfig {
  name: string;
  main: number;
  sub: number;
  rule: string;
  host?: string;
  details?: string[];
}

export interface RegistrationRecord {
  name: string;
  gender: Gender | string;
  weight: number | null;
  roles: Record<string, ActiveRole>;
  sports?: string[];
  position: string;
  substitute: string;
  note: string;
  updatedAt?: string;
}

export interface SportSummaryItem {
  name: string;
  main: number;
  sub: number;
  rule?: string;
  host?: string;
  mainCount: number;
  subCount: number;
  mainMale: number;
  mainFemale: number;
  totalMale?: number;
  totalFemale?: number;
  mainTotalWeight: number;
  สถานะ: string;
  status?: string;
  mainNames: string[];
  subNames: string[];
}

export interface PersonSummaryItem {
  name: string;
  gender: string;
  status: 'ลงทะเบียนแล้ว' | 'ยังไม่ลงทะเบียน';
  weight: number | null;
  sportValues: Record<string, string>; // e.g. '✓' | 'ตัวจริง' | 'สำรอง' | ''
  totalSports: number;
  mainCount: number;
  subCount: number;
  mainSports: string[];
  subSports: string[];
  position: string;
  substitute: string;
  note: string;
}

export interface SportsApiResponse {
  ok: boolean;
  success?: boolean;
  roster: RosterPerson[];
  sports: SportConfig[];
  registrations: RegistrationRecord[];
  sportSummary: SportSummaryItem[];
  personSummary: PersonSummaryItem[];
  message?: string;
}

export interface AddNamePayload {
  action: 'addName';
  name: string;
  gender: Gender;
}

export interface RegisterPayload {
  action: 'register';
  name: string;
  gender: Gender;
  weight: number | '';
  roles: Record<string, ActiveRole>;
  sports: string[];
  position: string;
  substitute: SubstituteWillingness;
  note: string;
}

import { GolfInstructor } from './types';

export const PROGRAM_NAME = '박상수 프로 골프 레슨 예약시스템';
export const HEAD_INSTRUCTOR_NAME = '박상수 프로';

export const GOLF_INSTRUCTORS: (GolfInstructor & { country?: string })[] = [
  { 
    id: 'pro_park', 
    name: '박상수 프로', 
    title: 'USTGF 정회원 / 헤드프로', 
    specialties: ['드라이버 비거리', '스윙 궤도 분석', '1:1 몰입 레슨', '필드 원포인트'] 
  }
];

export const DUMMY_COUNSELORS = GOLF_INSTRUCTORS;

export const LESSON_CATEGORIES = [
  '드라이버 / 우드 원포인트',
  '아이언 & 숏게임 정밀 레슨',
  '퍼팅 스페셜 (스트로크 & 라인)',
  '풀스윙 궤도 & 자세 교정',
  '비거리 향상 집중 클래스',
  '실전 필드 원포인트 준비',
  '입문자 / 비기너 기초 종합'
];

export const CATEGORIES = LESSON_CATEGORIES;

export const HANDICAP_LEVELS = [
  '입문 / 비기너 (구력 6개월 미만)',
  '초급자 (100타 이상 / 백돌이)',
  '중급자 (85~99타 / 90타대)',
  '상급자 (75~84타 / 싱글 지향)',
  '프로 지망생 / 주니어 선수'
];

export const TIME_SLOTS = [
  "09:00", "10:00", "11:00", "13:00", "14:00", "15:00", "16:00", "17:00", "18:00", "19:00", "20:00"
];

export const COUNTRY_COLORS: Record<string, { bg: string, text: string, border: string }> = {
  '드라이버 / 우드 원포인트': { bg: 'bg-emerald-500/10', text: 'text-emerald-400', border: 'border-emerald-500/20' },
  '아이언 & 숏게임 정밀 레슨': { bg: 'bg-blue-500/10', text: 'text-blue-400', border: 'border-blue-500/20' },
  '퍼팅 스페셜 (스트로크 & 라인)': { bg: 'bg-amber-500/10', text: 'text-amber-400', border: 'border-amber-500/20' },
  '풀스윙 궤도 & 자세 교정': { bg: 'bg-purple-500/10', text: 'text-purple-400', border: 'border-purple-500/20' },
  '비거리 향상 집중 클래스': { bg: 'bg-rose-500/10', text: 'text-rose-400', border: 'border-rose-500/20' },
  '실전 필드 원포인트 준비': { bg: 'bg-teal-500/10', text: 'text-teal-400', border: 'border-teal-500/20' },
  '입문자 / 비기너 기초 종합': { bg: 'bg-indigo-500/10', text: 'text-indigo-400', border: 'border-indigo-500/20' }
};


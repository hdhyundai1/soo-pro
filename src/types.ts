export interface Member {
  uid?: string;
  id?: string;
  name: string;
  phone_number: string;
  total_allowed_lessons?: number; // 예약 가능 총 횟수 / 수강권 횟수
  handicap?: string; // e.g. '초보 (100타 이상)', '중급 (80~90타)', '상급 (싱글)'
  experience_years?: string; // e.g. '1년 미만', '1~3년', '3~5년', '5년 이상'
  notes?: string;
  created_at?: number | string;
}

export interface GolfInstructor {
  id: string;
  name: string;
  title: string; // e.g. 'USTGF 정회원 / 헤드프로'
  specialties: string[]; // e.g. ['드라이버 비거리', '스윙 궤도 분석', '숏게임']
  telegram_chat_id?: string;
  isRetired?: boolean;
}

export interface ReservationSlot {
  id?: string;
  instructor_id: string;
  date: string; // YYYY-MM-DD
  time: string; // HH:mm
  status: 'available' | 'booked' | 'blocked';
}

export interface LessonBooking {
  id?: string;
  member_id: string;
  member_name: string;
  phone_number: string;
  birth_date?: string;
  handicap?: string; // 구력/타수
  instructor_id: string;
  category: string; // 레슨 유형 (e.g. 드라이버/우드, 아이언/웨지, 퍼팅, 풀스윙 교정)
  status: '예약대기' | '예약확정' | '레슨완료' | '예약취소' | '노쇼';
  summary: string; // 레슨 요청사항 / 고민거리
  urgency?: 'high' | 'medium' | 'low';
  red_flag?: boolean; // 특이사항 표시
  created_at?: number | string;
  reservation_time?: string; // YYYY-MM-DDTHH:mm
  reservation_end_time?: string;
  member_password?: string;
  reminder_sent?: boolean;
  coaching_notes?: string; // 프로님의 피드백/코칭 메모
  action_result?: string;
}

// Aliases for compatibility during migration
export type CounselingTicket = LessonBooking;
export type Counselor = GolfInstructor;



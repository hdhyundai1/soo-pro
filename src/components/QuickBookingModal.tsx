import React, { useState, useEffect, useMemo } from 'react';
import { useCounselorStore } from '../store/counselorStore';
import { useMemberStore } from '../store/memberStore';
import { useTicketStore } from '../store/ticketStore';
import { useScheduleStore } from '../store/scheduleStore';
import { useFirestore } from '../hooks/useFirestore';
import { LESSON_CATEGORIES, HANDICAP_LEVELS } from '../constants';
import { X, Zap, Calendar, Clock, User, Phone, CheckCircle, AlertTriangle, Sparkles, Target } from 'lucide-react';
import { format, addDays, addMinutes, isSameDay } from 'date-fns';
import { safeDate } from '../utils/safeDate';
import clsx from 'clsx';

interface QuickBookingModalProps {
  isOpen: boolean;
  onClose: () => void;
  defaultCounselorId?: string;
  defaultDate?: Date;
}

const POPULAR_TIMES = ['09:00', '10:00', '11:00', '14:00', '15:00', '18:00', '19:00', '20:00'];

const ALL_TIME_OPTIONS = [
  "06:00", "06:30", "07:00", "07:30", "08:00", "08:30", "09:00", "09:30",
  "10:00", "10:30", "11:00", "11:30", "12:00", "12:30", "13:00", "13:30",
  "14:00", "14:30", "15:00", "15:30", "16:00", "16:30", "17:00", "17:30",
  "18:00", "18:30", "19:00", "19:30", "20:00", "20:30", "21:00", "21:30",
  "22:00", "22:30"
];

export const QuickBookingModal: React.FC<QuickBookingModalProps> = ({
  isOpen,
  onClose,
  defaultCounselorId,
  defaultDate
}) => {
  const counselors = useCounselorStore(state => state.counselors);
  const members = useMemberStore(state => state.members);
  const tickets = useTicketStore(state => state.tickets);
  const events = useScheduleStore(state => state.events);
  const { addTicket } = useFirestore();

  const [memberName, setMemberName] = useState('');
  const [phone, setPhone] = useState('010-');
  const [selectedCounselor, setSelectedCounselor] = useState(defaultCounselorId || 'pro_park');
  const [category, setCategory] = useState(LESSON_CATEGORIES[0]);
  const [handicap, setHandicap] = useState(HANDICAP_LEVELS[0]);
  
  const [selectedDateStr, setSelectedDateStr] = useState(
    format(defaultDate || new Date(), 'yyyy-MM-dd')
  );
  const [selectedTimeStr, setSelectedTimeStr] = useState('10:00');
  const [notes, setNotes] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [successMsg, setSuccessMsg] = useState('');

  useEffect(() => {
    if (defaultCounselorId) {
      setSelectedCounselor(defaultCounselorId);
    } else if (counselors.length > 0) {
      const active = counselors.find(c => !c.isRetired);
      if (active) setSelectedCounselor(active.id);
    }
  }, [defaultCounselorId, counselors]);

  useEffect(() => {
    if (defaultDate) {
      setSelectedDateStr(format(defaultDate, 'yyyy-MM-dd'));
    }
  }, [defaultDate]);

  // Quick Date presets
  const today = new Date();
  const tomorrow = addDays(today, 1);
  const dayAfterTomorrow = addDays(today, 2);

  // Check overlap for selected counselor, date and time
  const targetStart = useMemo(() => {
    return new Date(`${selectedDateStr}T${selectedTimeStr}:00`);
  }, [selectedDateStr, selectedTimeStr]);

  const targetEnd = useMemo(() => {
    return addMinutes(targetStart, 30);
  }, [targetStart]);

  const hasConflict = useMemo(() => {
    if (isNaN(targetStart.getTime())) return false;

    // Check existing tickets
    const ticketOverlap = tickets.some(t => {
      const instId = (t as any).instructor_id || (t as any).counselor_id;
      if (instId !== selectedCounselor) return false;
      if (t.status === '예약취소' || t.status === '노쇼') return false;
      if (!t.reservation_time) return false;

      const tStart = safeDate(t.reservation_time);
      const tEnd = addMinutes(tStart, 30);
      return targetStart < tEnd && targetEnd > tStart;
    });

    // Check instructor off/event schedules
    const eventOverlap = events.some(e => {
      const instId = e.counselorId || e.instructor_id;
      if (instId !== selectedCounselor) return false;
      const eStart = safeDate(e.start);
      const eEnd = e.end ? safeDate(e.end) : addMinutes(eStart, 30);
      return targetStart < eEnd && targetEnd > eStart;
    });

    return ticketOverlap || eventOverlap;
  }, [tickets, events, selectedCounselor, targetStart, targetEnd]);

  // Member Search autocomplete list
  const memberSuggestions = useMemo(() => {
    if (!memberName.trim()) return [];
    const q = memberName.trim().toLowerCase();
    return members.filter(m => (m.name || '').toLowerCase().includes(q) || (m.phone_number || '').includes(q)).slice(0, 5);
  }, [memberName, members]);

  const selectExistingMember = (m: typeof members[0]) => {
    setMemberName(m.name);
    setPhone(m.phone_number);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!memberName.trim()) {
      alert('예약자 성함을 입력해 주세요.');
      return;
    }

    // Note: if hasConflict is true, warning banner is displayed in form

    setIsSubmitting(true);
    try {
      const ticketId = 'quick-' + Date.now();
      await addTicket({
        member_id: ticketId,
        member_name: memberName.trim(),
        phone_number: phone.trim() || '연락처 미입력',
        handicap: handicap,
        category: category,
        status: '예약확정',
        summary: notes.trim() || '간편 레슨 예약',
        reservation_time: targetStart.toISOString(),
        reservation_end_time: targetEnd.toISOString(),
        instructor_id: selectedCounselor,
        created_at: new Date().toISOString()
      });

      setSuccessMsg(`⚡ '${memberName.trim()}' 회원님의 레슨 예약이 간편 등록되었습니다!`);
      setTimeout(() => {
        setSuccessMsg('');
        setIsSubmitting(false);
        onClose();
      }, 1200);
    } catch (error) {
      console.error(error);
      alert('예약 등록 중 오류가 발생했습니다.');
      setIsSubmitting(false);
    }
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-md flex items-center justify-center p-3 sm:p-4 animate-fade-in">
      <div className="bg-apple-gray border border-white/10 rounded-2xl shadow-2xl w-full max-w-lg overflow-hidden flex flex-col max-h-[92vh]">
        {/* Header */}
        <div className="px-5 py-3.5 bg-gradient-to-r from-emerald-950/80 via-gray-900 to-gray-900 border-b border-gray-600 flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-emerald-500/20 text-emerald-400 flex items-center justify-center border border-emerald-400">
              <Zap className="w-5 h-5 fill-emerald-400" />
            </div>
            <div>
              <h3 className="text-lg font-extrabold text-white flex items-center gap-1.5">
                간편 레슨 예약
              </h3>
              <p className="text-xs text-gray-200 font-medium">회원가입 없이 스케줄을 바로 예약합니다</p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 hover:bg-white/10 rounded-xl text-gray-300 hover:text-white transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Success Banner overlay */}
        {successMsg ? (
          <div className="p-8 text-center space-y-3 my-auto">
            <CheckCircle className="w-12 h-12 text-emerald-400 mx-auto animate-bounce" />
            <p className="text-lg font-extrabold text-white">{successMsg}</p>
            <p className="text-sm text-emerald-300 font-mono font-bold">스케줄 및 대시보드에 즉시 반영되었습니다.</p>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="p-5 overflow-y-auto custom-scrollbar space-y-4 text-sm">
            {/* Quick Member Info Input */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <label className="text-xs sm:text-sm font-extrabold text-gray-100 flex items-center gap-1">
                  <User className="w-4 h-4 text-emerald-400" /> 예약자 성함 & 연락처
                </label>
                <span className="text-xs text-emerald-300 font-extrabold bg-emerald-950 px-2.5 py-0.5 rounded-full border border-emerald-400">
                  ⚡ 회원가입 불필요
                </span>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div className="relative">
                  <input
                    type="text"
                    required
                    value={memberName}
                    onChange={e => setMemberName(e.target.value)}
                    placeholder="성함 (예: 홍길동)"
                    className="w-full px-3.5 py-2.5 bg-black/80 border border-gray-500 rounded-xl text-white font-extrabold text-sm placeholder-gray-400 focus:outline-none focus:border-emerald-400"
                  />
                  {/* Autocomplete dropdown if typing registered member */}
                  {memberSuggestions.length > 0 && (
                    <div className="absolute left-0 right-0 top-full mt-1 bg-gray-900 border border-emerald-400 rounded-xl overflow-hidden z-20 shadow-2xl divide-y divide-gray-700">
                      {memberSuggestions.map((m, idx) => (
                        <button
                          key={m.id ? `${m.id}_sug_${idx}` : `sug_${idx}`}
                          type="button"
                          onClick={() => selectExistingMember(m)}
                          className="w-full text-left px-3.5 py-2.5 hover:bg-emerald-950/80 text-white flex items-center justify-between text-xs sm:text-sm"
                        >
                          <span className="font-extrabold text-white">{m.name}</span>
                          <span className="text-emerald-300 font-mono font-bold">{m.phone_number}</span>
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                <div>
                  <input
                    type="text"
                    value={phone}
                    onChange={e => setPhone(e.target.value)}
                    placeholder="연락처 (010-0000-0000)"
                    className="w-full px-3.5 py-2.5 bg-black/80 border border-gray-500 rounded-xl text-white font-mono font-bold text-sm placeholder-gray-400 focus:outline-none focus:border-emerald-400"
                  />
                </div>
              </div>

              {/* Registered Members Quick Chips */}
              {members.length > 0 && (
                <div className="flex items-center gap-1.5 overflow-x-auto pt-1 pb-1 custom-scrollbar">
                  <span className="text-xs text-gray-300 font-extrabold whitespace-nowrap">등록회원 선택:</span>
                  {members.slice(0, 6).map((m, idx) => (
                    <button
                      key={m.id ? `${m.id}_quick_${idx}` : `quick_${idx}`}
                      type="button"
                      onClick={() => selectExistingMember(m)}
                      className="px-2.5 py-1 bg-gray-800 hover:bg-emerald-950 text-gray-100 hover:text-emerald-200 border border-gray-600 rounded-lg text-xs font-bold whitespace-nowrap transition-colors"
                    >
                      {m.name}
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Instructor & Lesson Subject */}
            <div className={counselors.length > 1 ? "grid grid-cols-2 gap-2.5" : "block"}>
              {counselors.length > 1 && (
                <div>
                  <label className="block text-xs sm:text-sm font-extrabold text-gray-100 mb-1">담당 레슨 프로</label>
                  <select
                    value={selectedCounselor}
                    onChange={e => setSelectedCounselor(e.target.value)}
                    className="w-full px-3 py-2.5 bg-black/80 border border-gray-500 rounded-xl text-white font-bold text-xs sm:text-sm focus:outline-none focus:border-emerald-400"
                  >
                    {counselors.map(c => (
                      <option key={c.id} value={c.id} className="bg-gray-900">
                        {c.name.includes('프로') ? c.name : `${c.name} 프로`} ({c.title || '프로'})
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div>
                <label className="block text-xs sm:text-sm font-extrabold text-gray-100 mb-1">레슨 과목</label>
                <select
                  value={category}
                  onChange={e => setCategory(e.target.value)}
                  className="w-full px-3 py-2.5 bg-black/80 border border-gray-500 rounded-xl text-white font-bold text-xs sm:text-sm focus:outline-none focus:border-emerald-400"
                >
                  {LESSON_CATEGORIES.map(cat => (
                    <option key={cat} value={cat} className="bg-gray-900">{cat}</option>
                  ))}
                </select>
              </div>
            </div>

            {/* Date Quick Selector */}
            <div className="space-y-1.5">
              <label className="text-xs sm:text-sm font-extrabold text-gray-100 flex items-center gap-1">
                <Calendar className="w-4 h-4 text-emerald-400" /> 레슨 예약 날짜 선택
              </label>

              <div className="grid grid-cols-4 gap-1.5">
                {[
                  { label: `오늘 (${format(today, 'MM/dd')})`, dateStr: format(today, 'yyyy-MM-dd') },
                  { label: `내일 (${format(tomorrow, 'MM/dd')})`, dateStr: format(tomorrow, 'yyyy-MM-dd') },
                  { label: `모레 (${format(dayAfterTomorrow, 'MM/dd')})`, dateStr: format(dayAfterTomorrow, 'yyyy-MM-dd') }
                ].map(preset => (
                  <button
                    key={preset.dateStr}
                    type="button"
                    onClick={() => setSelectedDateStr(preset.dateStr)}
                    className={clsx(
                      "py-2 rounded-xl text-xs font-extrabold border transition-all whitespace-nowrap",
                      selectedDateStr === preset.dateStr
                        ? "bg-emerald-500 text-black border-emerald-400 shadow-[0_0_10px_rgba(16,185,129,0.3)]"
                        : "bg-gray-800 text-gray-200 border-gray-600 hover:border-white/30"
                    )}
                  >
                    {preset.label}
                  </button>
                ))}

                <input
                  type="date"
                  value={selectedDateStr}
                  onChange={e => setSelectedDateStr(e.target.value)}
                  className="w-full px-2 py-1.5 bg-black/80 border border-gray-500 rounded-xl text-white text-xs font-mono font-bold focus:outline-none focus:border-emerald-400 text-center"
                />
              </div>
            </div>

            {/* Time Quick Selector */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <label className="text-xs sm:text-sm font-extrabold text-gray-100 flex items-center gap-1">
                  <Clock className="w-4 h-4 text-emerald-400" /> 예약 타임 선택 (30분 단위)
                </label>
                <span className="text-xs font-mono text-emerald-300 font-extrabold">
                  {selectedDateStr} {selectedTimeStr}
                </span>
              </div>

              {/* Popular time chips */}
              <div className="grid grid-cols-4 sm:grid-cols-8 gap-1">
                {POPULAR_TIMES.map(t => (
                  <button
                    key={t}
                    type="button"
                    onClick={() => setSelectedTimeStr(t)}
                    className={clsx(
                      "py-2 rounded-lg text-xs sm:text-sm font-mono font-extrabold transition-all border",
                      selectedTimeStr === t
                        ? "bg-emerald-500 text-black border-emerald-400 shadow-md"
                        : "bg-gray-800 text-gray-200 border-gray-600 hover:bg-white/10"
                    )}
                  >
                    {t}
                  </button>
                ))}
              </div>

              {/* Full time select dropdown */}
              <select
                value={selectedTimeStr}
                onChange={e => setSelectedTimeStr(e.target.value)}
                className="w-full px-3 py-2.5 bg-black/80 border border-gray-500 rounded-xl text-emerald-300 font-mono font-extrabold text-sm focus:outline-none focus:border-emerald-400"
              >
                {ALL_TIME_OPTIONS.map(t => (
                  <option key={t} value={t} className="bg-gray-900 text-white">{t}</option>
                ))}
              </select>
            </div>

            {/* Conflict Alert Warning */}
            {hasConflict && (
              <div className="p-3 bg-amber-950 border border-amber-400 rounded-xl flex items-center gap-2 text-amber-200 text-xs font-extrabold">
                <AlertTriangle className="w-4 h-4 shrink-0 text-amber-300" />
                <span>선택하신 시간({selectedTimeStr})에 이미 레슨 또는 휴무 일정이 있습니다.</span>
              </div>
            )}

            {/* Notes */}
            <div>
              <label className="block text-xs sm:text-sm font-extrabold text-gray-200 mb-1">골프 구력 / 요청 메모</label>
              <input
                type="text"
                value={notes}
                onChange={e => setNotes(e.target.value)}
                placeholder="예: 드라이버 비거리 원포인트 교정 요청"
                className="w-full px-3 py-2.5 bg-black/80 border border-gray-500 rounded-xl text-white font-medium text-xs sm:text-sm focus:outline-none focus:border-emerald-400 placeholder:text-gray-400"
              />
            </div>

            {/* Submit buttons */}
            <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-gray-700">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-3 bg-gray-800 hover:bg-gray-700 text-gray-200 text-xs sm:text-sm font-extrabold rounded-xl transition-colors border border-gray-600"
              >
                취소
              </button>
              <button
                type="submit"
                disabled={isSubmitting}
                className="px-6 py-3 bg-emerald-500 hover:bg-emerald-400 text-black text-xs sm:text-sm font-extrabold rounded-xl transition-all shadow-[0_0_15px_rgba(16,185,129,0.4)] flex items-center gap-1.5"
              >
                <Zap className="w-4 h-4 fill-black" />
                {isSubmitting ? '예약 처리 중...' : '간편 레슨 예약 완료'}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
};

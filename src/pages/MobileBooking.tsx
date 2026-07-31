import React, { useState, useEffect, useMemo } from 'react';
import { ChevronRight, Check, List, Plus, AlertTriangle, Calendar, User, Trophy, Award, Trash2, Zap, Clock, Sparkles, Edit2, CheckCircle2 } from 'lucide-react';
import { useFirestore } from '../hooks/useFirestore';
import { useAuthStore } from '../store/authStore';
import { LESSON_CATEGORIES, HANDICAP_LEVELS, GOLF_INSTRUCTORS, PROGRAM_NAME } from '../constants';
import { useCounselorStore } from '../store/counselorStore';
import { useScheduleStore } from '../store/scheduleStore';
import { useTicketStore } from '../store/ticketStore';
import { useMemberStore } from '../store/memberStore';
import { format, addDays, addMinutes, isSameDay } from 'date-fns';
import { safeFormat, safeDate } from '../utils/safeDate';
import clsx from 'clsx';

const TIME_SLOTS_30MIN = [
  '09:00', '09:30', '10:00', '10:30', '11:00', '11:30',
  '12:00', '12:30', '13:00', '13:30', '14:00', '14:30',
  '15:00', '15:30', '16:00', '16:30', '17:00', '17:30',
  '18:00', '18:30', '19:00', '19:30', '20:00'
];

export const MobileBooking = () => {
  const { addTicket, checkNoShowPenalty, deleteTicket } = useFirestore();
  const { user } = useAuthStore();
  const { events: scheduleEvents } = useScheduleStore();
  const { tickets } = useTicketStore();
  const counselors = useCounselorStore(state => state.counselors);
  const members = useMemberStore(state => state.members);

  const [activeTab, setActiveTab] = useState<'book' | 'history'>('book');
  const [isProcessing, setIsProcessing] = useState(false);
  const [toastMessage, setToastMessage] = useState('');
  const [deletingTicketId, setDeletingTicketId] = useState<string | null>(null);

  // Auto remember member profile in LocalStorage
  const [memberName, setMemberName] = useState(user?.name || '');
  const [phoneNumber, setPhoneNumber] = useState(user?.phone_number || '');
  const [handicap, setHandicap] = useState('초급자 (100타 이상 / 백돌이)');
  const [memberPassword, setMemberPassword] = useState(user?.password || '1234');
  const [isEditingProfile, setIsEditingProfile] = useState(false);

  const [category, setCategory] = useState(LESSON_CATEGORIES[0]);
  const [selectedCounselorId, setSelectedCounselorId] = useState('pro_park');
  const [summary, setSummary] = useState(''); // 고민거리/요청사항

  // Schedule selection
  const todayStr = format(new Date(), 'yyyy-MM-dd');
  const [selectedDate, setSelectedDate] = useState(todayStr);
  const [selectedTime, setSelectedTime] = useState('');

  // State for Custom Date Picker Modal
  const [isDatePickerOpen, setIsDatePickerOpen] = useState(false);

  // Confirmation Modal/Sheet state
  const [confirmingSlot, setConfirmingSlot] = useState<{ date: string; time: string } | null>(null);

  // Load saved member info from localStorage on mount
  useEffect(() => {
    try {
      const saved = localStorage.getItem('ustgf_member_profile');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (parsed.name && !memberName) setMemberName(parsed.name);
        if (parsed.phone && !phoneNumber) setPhoneNumber(parsed.phone);
        if (parsed.handicap) setHandicap(parsed.handicap);
        if (parsed.password) setMemberPassword(parsed.password);
      }
    } catch (e) {
      console.error(e);
    }
  }, []);

  // Sync default counselor
  useEffect(() => {
    if (counselors.length > 0) {
      const active = counselors.find(c => !c.isRetired);
      if (active) setSelectedCounselorId(active.id);
    }
  }, [counselors]);

  // Helper to format day of week in Korean
  const getKoreanDayOfWeek = (dateStr: string) => {
    try {
      const days = ['일', '월', '화', '수', '목', '금', '토'];
      const d = safeDate(dateStr);
      return days[d.getDay()];
    } catch {
      return '';
    }
  };

  // Quick Date presets
  const today = new Date();
  const tomorrow = addDays(today, 1);
  const dayAfterTomorrow = addDays(today, 2);

  // Available slots for selected Date
  const slotStatusList = useMemo(() => {
    return TIME_SLOTS_30MIN.map(time => {
      const slotStart = new Date(`${selectedDate}T${time}:00`);
      const slotEnd = addMinutes(slotStart, 30);

      // Check schedule events (personal schedule, leave, etc.)
      const isBookedEvent = scheduleEvents.some(e => {
        if (e.counselorId !== selectedCounselorId && e.instructor_id !== selectedCounselorId) return false;
        if (!e.start) return false;
        const eStart = safeDate(e.start);
        const eEnd = e.end ? safeDate(e.end) : addMinutes(eStart, 30);
        return (slotStart < eEnd && slotEnd > eStart);
      });

      // Check existing lesson bookings
      const isBookedTicket = tickets.some(t => {
        if (t.status === '예약취소' || t.status === '노쇼') return false;
        const instId = (t as any).instructor_id || (t as any).counselor_id;
        if (instId !== selectedCounselorId) return false;
        if (!t.reservation_time) return false;
        const tStart = safeDate(t.reservation_time);
        const tEnd = addMinutes(tStart, 30);
        return (slotStart < tEnd && slotEnd > tStart);
      });

      const isBooked = isBookedEvent || isBookedTicket;
      const isPast = slotStart < new Date();
      const isAvailable = !isBooked && !isPast;

      return {
        time,
        endTime: format(slotEnd, 'HH:mm'),
        isAvailable,
        isBooked,
        isPast
      };
    });
  }, [selectedDate, selectedCounselorId, scheduleEvents, tickets]);

  // Handle Quick Booking Submit
  const handleQuickSubmit = async (targetDate: string, targetTime: string) => {
    if (!memberName.trim()) {
      alert('예약자 성함을 입력해 주세요.');
      setIsEditingProfile(true);
      return;
    }
    if (!phoneNumber || phoneNumber.length < 9) {
      alert('연락처를 입력해 주세요.');
      setIsEditingProfile(true);
      return;
    }
    if (!memberPassword || memberPassword.length !== 4) {
      alert('예약 확인용 비밀번호 4자리를 입력해 주세요.');
      setIsEditingProfile(true);
      return;
    }

    const cleanPhone = phoneNumber.replace(/[^0-9]/g, '');
    const memberUid = user?.uid || cleanPhone || memberName.trim();

    // Check if user is registered in Firestore by instructor
    if (!currentMemberData) {
      alert(`⚠️ [예약 불가] 프로 회원 등록이 필요합니다.\n\n담당 프로님이 '회원 관리' 메뉴에서 회원(수강권)을 먼저 등록해 주셔야 온라인 레슨 예약을 이용하실 수 있습니다.\n\n- 입력 정보: ${memberName.trim()} (${phoneNumber})\n\n성함과 연락처를 담당 프로님께 등록된 정보와 동일하게 입력하시거나, 프로님께 회원 등록을 요청해 주세요.`);
      setIsEditingProfile(true);
      return;
    }

    // Check pass remaining count safety limit
    if (remainingCount <= 0) {
      alert(`⚠️ 사용 가능한 수강권 횟수가 없습니다!\n\n- 등록된 총 수강권: ${totalAllowedLessons}회\n- 완료한 레슨: ${completedCount}회\n- 잔여 횟수: 0회\n\n수강권 재등록(연장) 하신 후 예약을 신청해 주세요.`);
      return;
    }

    try {
      const isPenalized = await checkNoShowPenalty(memberUid);
      if (isPenalized) {
        alert("노쇼 누적으로 온라인 예약이 제한되었습니다. 강습 센터로 문의해 주세요.");
        return;
      }
    } catch (err) {
      console.error("Penalty check error:", err);
    }

    setIsProcessing(true);
    setToastMessage('⚡ 레슨 예약을 신청하고 있습니다...');

    try {
      // Save profile to localStorage for future 1-second auto bookings
      try {
        localStorage.setItem('ustgf_member_profile', JSON.stringify({
          name: memberName.trim(),
          phone: phoneNumber,
          handicap,
          password: memberPassword
        }));
      } catch (e) {
        console.error(e);
      }

      const slotStart = new Date(`${targetDate}T${targetTime}:00`);
      const slotEnd = addMinutes(slotStart, 30);

      const ticketData = {
        member_id: memberUid,
        member_name: memberName.trim(),
        phone_number: phoneNumber,
        handicap: handicap,
        instructor_id: selectedCounselorId,
        category: category,
        status: '예약대기' as const,
        summary: summary.trim() || `${category} 신청 (${handicap})`,
        reservation_time: slotStart.toISOString(),
        reservation_end_time: slotEnd.toISOString(),
        member_password: memberPassword,
        created_at: Date.now()
      };

      await addTicket(ticketData as any);

      setConfirmingSlot(null);
      setToastMessage('⚡ 레슨 예약 신청이 완료되었습니다! 프로님이 확정 후 안내드립니다.');
      setActiveTab('history');
      setSummary('');
    } catch (error) {
      console.error(error);
      setToastMessage('예약 신청 중 오류가 발생했습니다.');
    } finally {
      setIsProcessing(false);
      setTimeout(() => setToastMessage(''), 3500);
    }
  };

  const myTickets = useMemo(() => {
    const cleanPhone = phoneNumber.replace(/[^0-9]/g, '');
    const cleanName = memberName.trim();

    if (!cleanPhone && !cleanName && !user?.uid) {
      return [];
    }

    return tickets
      .filter(t => {
        const tCleanPhone = t.phone_number ? t.phone_number.replace(/[^0-9]/g, '') : '';
        const tCleanName = t.member_name ? t.member_name.trim() : '';

        // 1. 로그인 유저 ID 매칭
        if (user?.uid && (t as any).member_id === user.uid) {
          if (cleanName && tCleanName && tCleanName !== cleanName) return false;
          if (cleanPhone && tCleanPhone && tCleanPhone !== cleanPhone) return false;
          return true;
        }

        // 2. 예약자명과 연락처가 모두 있는 경우 -> 두 항목이 모두 정확히 일치해야 함
        if (cleanPhone && cleanName) {
          return tCleanPhone === cleanPhone && tCleanName === cleanName;
        }

        // 3. 연락처만 입력된 경우
        if (cleanPhone && cleanPhone.length >= 8) {
          return tCleanPhone === cleanPhone;
        }

        // 4. 이름만 입력된 경우
        if (cleanName) {
          return tCleanName === cleanName;
        }

        return false;
      })
      .sort((a, b) => safeDate(b.created_at).getTime() - safeDate(a.created_at).getTime());
  }, [tickets, user, phoneNumber, memberName]);

  // 회원의 등록된 수강권 데이터 조회
  const currentMemberData = useMemo(() => {
    const cleanPhone = phoneNumber.replace(/[^0-9]/g, '');
    const cleanName = memberName.trim();
    if (!cleanPhone && !cleanName) return null;

    return members.find(m => {
      const mPhone = m.phone_number ? m.phone_number.replace(/[^0-9]/g, '') : '';
      const mName = m.name ? m.name.trim() : '';
      if (cleanPhone && cleanName) return mPhone === cleanPhone && mName === cleanName;
      if (cleanPhone) return mPhone === cleanPhone;
      if (cleanName) return mName === cleanName;
      return false;
    }) || null;
  }, [members, phoneNumber, memberName]);

  const totalAllowedLessons = currentMemberData?.total_allowed_lessons ?? 10;

  // 전체 완료된 레슨 오름차순 (시간순)
  const completedListAsc = useMemo(() => {
    return [...myTickets]
      .filter(t => t.status === '레슨완료')
      .sort((a, b) => safeDate(a.created_at || a.reservation_time).getTime() - safeDate(b.created_at || b.reservation_time).getTime());
  }, [myTickets]);

  const completedCount = completedListAsc.length;
  // 예약 진행 중인 티켓 (예약대기, 예약확정)
  const pendingOrConfirmedCount = myTickets.filter(t => t.status === '예약대기' || t.status === '예약확정').length;
  // 완료 기준 실제 잔여 횟수 (총 수강권 - 완료 건수)
  const remainingCount = Math.max(0, totalAllowedLessons - completedCount);
  // 예약/대기건까지 차감했을 때 잔여 횟수
  const remainingAfterPending = Math.max(0, totalAllowedLessons - completedCount - pendingOrConfirmedCount);

  // 차수 및 회차 계산 (10회 수강권 패키지 기준)
  const totalPassesCount = Math.max(1, Math.ceil(totalAllowedLessons / 10));
  const currentPassIndex = Math.min(totalPassesCount, Math.floor(completedCount / 10) + 1);
  const currentSessionInPass = completedCount === 0 ? 0 : ((completedCount - 1) % 10) + 1;

  // 개별 티켓 회차 정보 매핑 (예: "1차 수강권 1/10", "2차 수강권 1/10")
  const ticketPassMap = useMemo(() => {
    const map: Record<string, string> = {};
    completedListAsc.forEach((t, idx) => {
      if (!t.id) return;
      const count = idx + 1;
      const passIdx = Math.floor((count - 1) / 10) + 1;
      const sessionNum = ((count - 1) % 10) + 1;
      map[t.id] = `${passIdx}차 수강권 ${sessionNum}/10`;
    });
    return map;
  }, [completedListAsc]);

  const activeCounselorObj = counselors.find(c => c.id === selectedCounselorId) || GOLF_INSTRUCTORS[0];

  return (
    <div className="max-w-xl mx-auto min-h-full flex flex-col pb-8 relative text-xs">
      {/* Header Banner */}
      <div className="glass-panel p-5 mb-5 rounded-3xl border border-emerald-500/30 bg-gradient-to-b from-emerald-950/40 via-black/60 to-black/80 text-center relative overflow-hidden shadow-2xl">
        <div className="absolute -top-10 -right-10 w-40 h-40 bg-emerald-500/10 rounded-full blur-3xl pointer-events-none" />
        <div className="absolute -bottom-10 -left-10 w-40 h-40 bg-amber-500/10 rounded-full blur-3xl pointer-events-none" />
        
        <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-amber-400/10 border border-amber-400/30 text-amber-300 font-luxury text-[10px] font-bold tracking-widest uppercase mb-2">
          <Award className="w-3.5 h-3.5 text-amber-400" />
          <span>USTGF CLASS A MEMBER ACADEMY</span>
        </div>
        <h1 className="text-xl md:text-2xl font-extrabold text-white tracking-tight">{PROGRAM_NAME}</h1>
        <p className="text-[11px] text-gray-300 mt-1 font-medium">원하시는 레슨 가능 일시를 선택하면 실시간으로 예약이 접수됩니다</p>
      </div>

      {/* Navigation Tabs */}
      <div className="flex gap-2 mb-5">
        <button
          onClick={() => setActiveTab('book')}
          className={clsx(
            "flex-1 py-3 rounded-2xl text-xs font-bold transition-all flex items-center justify-center gap-1.5",
            activeTab === 'book'
              ? 'bg-emerald-500 text-black shadow-[0_0_20px_rgba(16,185,129,0.3)]'
              : 'bg-white/5 text-gray-400 hover:bg-white/10'
          )}
        >
          <Zap className="w-4 h-4 fill-current" />
          <span>간편 레슨 예약</span>
        </button>

        <button
          onClick={() => setActiveTab('history')}
          className={clsx(
            "flex-1 py-3 rounded-2xl text-xs font-bold transition-all flex items-center justify-center gap-1.5",
            activeTab === 'history'
              ? 'bg-emerald-500 text-black shadow-[0_0_20px_rgba(16,185,129,0.3)]'
              : 'bg-white/5 text-gray-400 hover:bg-white/10'
          )}
        >
          <List className="w-4 h-4" />
          <span>내 예약 내역 ({myTickets.length})</span>
        </button>
      </div>

      {/* Reservation History Tab */}
      {activeTab === 'history' && (
        <div className="space-y-4 animate-fade-in pb-8">
          {/* 수강권 진행 현황 요약 카드 */}
          {(memberName || phoneNumber) && (
            <div className="glass-panel p-4 rounded-3xl border border-emerald-500/30 bg-gradient-to-br from-emerald-950/40 via-black/60 to-black/80 space-y-3 mb-4 shadow-xl">
              <div className="flex justify-between items-center border-b border-white/10 pb-2.5">
                <div className="flex items-center gap-2">
                  <Award className="w-4 h-4 text-emerald-400" />
                  <span className="font-bold text-white text-sm">나의 수강권 이용 현황</span>
                </div>
                <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 border border-emerald-500/30">
                  총 {totalAllowedLessons}회 수강권
                </span>
              </div>

              <div className="grid grid-cols-3 gap-2 text-center">
                <div className="bg-black/60 p-2.5 rounded-2xl border border-gray-700">
                  <p className="text-xs font-extrabold text-gray-300">완료한 레슨</p>
                  <p className="text-lg font-extrabold text-sky-300 mt-0.5">{completedCount}회</p>
                </div>
                <div className="bg-black/60 p-2.5 rounded-2xl border border-gray-700">
                  <p className="text-xs font-extrabold text-gray-300">현재 수강권 회차</p>
                  <p className="text-lg font-extrabold text-emerald-300 mt-0.5">
                    {currentSessionInPass}/10 <span className="text-xs font-bold text-emerald-400 font-sans">({currentPassIndex}차/총{totalPassesCount}차)</span>
                  </p>
                </div>
                <div className="bg-black/60 p-2.5 rounded-2xl border border-gray-700">
                  <p className="text-xs font-extrabold text-gray-300">잔여 레슨</p>
                  <p className={`text-lg font-extrabold mt-0.5 ${remainingCount <= 2 ? 'text-amber-300' : 'text-emerald-300'}`}>
                    {remainingCount}회
                  </p>
                </div>
              </div>

              {pendingOrConfirmedCount > 0 && (
                <div className="text-[11px] text-gray-300 font-medium text-center bg-gray-900/80 py-1.5 px-3 rounded-xl border border-gray-700/60">
                  ⚡ 현재 <span className="text-amber-300 font-extrabold">예약/대기 {pendingOrConfirmedCount}건</span> 반영 시 완료 후 <span className="text-emerald-300 font-extrabold">{remainingAfterPending}회</span> 남습니다.
                </div>
              )}

              {/* Progress Bar */}
              <div className="space-y-1.5 pt-1">
                <div className="flex justify-between text-xs font-extrabold text-gray-200">
                  <span>{currentPassIndex}차 수강권 진행률 ({currentSessionInPass}/10)</span>
                  <span className="text-emerald-300 font-bold">{Math.round((currentSessionInPass / 10) * 100)}%</span>
                </div>
                <div className="w-full bg-gray-800 h-2.5 rounded-full overflow-hidden border border-gray-600">
                  <div 
                    className="bg-gradient-to-r from-emerald-500 to-teal-400 h-full rounded-full transition-all duration-500"
                    style={{ width: `${Math.min(100, (currentSessionInPass / 10) * 100)}%` }}
                  />
                </div>
              </div>

              {remainingCount <= 0 && (
                <div className="p-3 bg-red-950 border border-red-500 rounded-2xl text-xs font-extrabold text-red-200 flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 text-red-300 shrink-0" />
                  <span>잔여 수강권 횟수가 모두 소진되었습니다. 수강권을 연장 재등록해 주세요!</span>
                </div>
              )}
            </div>
          )}

          {myTickets.length === 0 ? (
            <div className="text-center py-16 text-gray-300 bg-gray-900/80 rounded-3xl border border-gray-700 border-dashed">
              <Calendar className="w-12 h-12 mx-auto text-emerald-400 mb-3" />
              <p className="text-sm font-bold text-white">신청된 레슨 예약 내역이 없습니다.</p>
              <button 
                onClick={() => setActiveTab('book')}
                className="mt-4 px-6 py-3 bg-emerald-500 text-black border border-emerald-400 rounded-xl text-sm font-extrabold hover:bg-emerald-400 transition-all shadow-[0_0_15px_rgba(16,185,129,0.3)]"
              >
                신규 레슨 예약하기
              </button>
            </div>
          ) : (
            myTickets.map((ticket, idx) => {
              const inst = counselors.find(c => c.id === ticket.instructor_id) || GOLF_INSTRUCTORS[0];
              const passLabel = ticket.id ? ticketPassMap[ticket.id] : null;

              return (
                <div key={ticket.id ? `${ticket.id}_${idx}` : `mticket_${idx}`} className="glass-panel p-4 md:p-5 rounded-3xl border border-gray-600 bg-gray-900/90 relative overflow-hidden space-y-2">
                  <div className="flex justify-between items-start mb-2.5">
                    <div>
                      <div className="flex items-center gap-2">
                        <h3 className="font-extrabold text-white text-base md:text-lg">
                          {ticket.category}
                        </h3>
                        {passLabel && (
                          <span className="px-2.5 py-0.5 bg-purple-950 text-purple-200 border border-purple-400 rounded-lg text-xs font-extrabold">
                            {passLabel}
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-emerald-300 font-extrabold mt-0.5">담당 프로: {inst?.name ? (inst.name.includes('프로') ? inst.name : `${inst.name} 프로`) : '박상수 프로'}</p>
                    </div>
                    <span className={`px-3 py-1 rounded-full text-xs font-extrabold border ${
                      ticket.status === '예약대기' ? 'bg-amber-950 text-amber-200 border-amber-400' :
                      ticket.status === '예약확정' ? 'bg-emerald-950 text-emerald-200 border-emerald-400' :
                      ticket.status === '레슨완료' ? 'bg-sky-950 text-sky-200 border-sky-400' :
                      ticket.status === '노쇼' ? 'bg-purple-950 text-purple-200 border-purple-400' :
                      'bg-rose-950 text-rose-200 border-rose-400'
                    }`}>
                      {ticket.status}
                    </span>
                  </div>

                  <div className="bg-black/80 rounded-2xl p-3.5 mb-3 border border-gray-700 space-y-2 text-xs sm:text-sm">
                    <div className="flex justify-between items-center text-gray-200">
                      <span className="text-gray-400 font-extrabold">예약 일시</span>
                      <span className="font-extrabold text-emerald-300 font-mono text-sm sm:text-base">
                        {ticket.reservation_time ? safeFormat(ticket.reservation_time, 'yyyy년 MM월 dd일 (EEE) HH:mm') : '시간 미지정'}
                      </span>
                    </div>
                    <div className="flex justify-between items-center text-gray-200">
                      <span className="text-gray-400 font-extrabold">회원 정보</span>
                      <span className="text-white font-bold">{ticket.member_name} ({ticket.handicap || '타수 미기입'})</span>
                    </div>
                    {ticket.summary && (
                      <div className="pt-2 border-t border-gray-700 text-gray-200">
                        <span className="text-gray-300 block text-xs font-extrabold mb-1">고민거리 / 요청사항</span>
                        <p className="bg-gray-800 p-2.5 rounded-xl text-xs sm:text-sm text-white font-medium">{ticket.summary}</p>
                      </div>
                    )}
                  </div>

                  <div className="flex justify-between items-center">
                    <span className="text-xs text-gray-400 font-mono font-bold">ID: {ticket.id?.substring(0, 8)}</span>
                    {ticket.status === '레슨완료' ? (
                      <span className="px-3 py-1.5 bg-gray-800/90 text-gray-400 border border-gray-700 rounded-xl text-xs font-bold flex items-center gap-1 cursor-not-allowed">
                        <CheckCircle2 className="w-3.5 h-3.5 text-sky-400" /> 레슨 완료 (취소 불가)
                      </span>
                    ) : (
                      <button
                        onClick={() => setDeletingTicketId(ticket.id!)}
                        className="px-3 py-1.5 bg-rose-950 text-rose-200 border border-rose-400 hover:bg-rose-900 rounded-xl text-xs font-extrabold transition-colors flex items-center gap-1 shadow"
                      >
                        <Trash2 className="w-3.5 h-3.5" /> 예약 취소
                      </button>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>
      )}

      {/* Delete Confirmation Modal */}
      {deletingTicketId && (
        <div className="fixed top-0 left-0 w-full h-[100dvh] bg-black/80 backdrop-blur-sm flex items-center justify-center z-[60] p-4">
          <div className="glass-panel w-full max-w-sm p-5 flex flex-col items-center text-center animate-fade-in border border-red-500/30 rounded-3xl">
            <div className="w-10 h-10 rounded-full bg-red-500/20 flex items-center justify-center mb-3">
              <AlertTriangle className="w-5 h-5 text-red-400" />
            </div>
            <h3 className="text-base font-bold text-white mb-1">예약 취소 확인</h3>
            <p className="text-xs text-gray-400 mb-5">신청하신 레슨 예약을 취소하시겠습니까?</p>
            <div className="flex gap-2.5 w-full">
              <button 
                onClick={() => setDeletingTicketId(null)}
                className="flex-1 px-4 py-2.5 bg-white/5 border border-white/10 hover:bg-white/10 rounded-xl text-white text-xs font-bold"
              >
                돌아가기
              </button>
              <button 
                onClick={async () => {
                  if (deletingTicketId) {
                    const targetTicket = tickets.find(t => t.id === deletingTicketId);
                    if (targetTicket?.status === '레슨완료') {
                      alert('이미 레슨 완료 처리된 내역은 취소할 수 없습니다.');
                      setDeletingTicketId(null);
                      return;
                    }
                    try {
                      await deleteTicket(deletingTicketId);
                      setToastMessage('예약이 취소되었습니다.');
                    } catch(err) {
                      console.error(err);
                      setToastMessage('취소 처리에 실패했습니다.');
                    }
                  }
                  setDeletingTicketId(null);
                  setTimeout(() => setToastMessage(''), 3000);
                }}
                className="flex-1 px-4 py-2.5 bg-red-500 hover:bg-red-600 rounded-xl text-white text-xs font-bold shadow-[0_0_15px_rgba(239,68,68,0.3)]"
              >
                취소 실행
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Streamlined One-Screen Fast Booking */}
      {activeTab === 'book' && (
        <div className="space-y-4 animate-fade-in">
          {/* Card 1: Member Profile Summary */}
          <div className="glass-panel p-4 rounded-2xl border border-white/10 space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-emerald-400">
                <User className="w-4 h-4" />
                <span className="font-bold text-xs text-white">예약자 정보</span>
                {memberName && phoneNumber && !isEditingProfile && (
                  <span className="text-[10px] bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 px-2 py-0.5 rounded-full font-mono flex items-center gap-1">
                    <CheckCircle2 className="w-3 h-3" /> 자동저장됨
                  </span>
                )}
              </div>
              <button
                type="button"
                onClick={() => setIsEditingProfile(!isEditingProfile)}
                className="text-[11px] text-gray-400 hover:text-white flex items-center gap-1 bg-white/5 hover:bg-white/10 px-2.5 py-1 rounded-lg border border-white/10 transition-colors"
              >
                <Edit2 className="w-3 h-3" /> {isEditingProfile ? '접기' : '수정'}
              </button>
            </div>

            {/* If profile set & not editing, show clean compact badge */}
            {!isEditingProfile && memberName && phoneNumber ? (
              <div className="space-y-2">
                <div className="bg-black/40 border border-white/10 rounded-xl p-3 flex items-center justify-between text-xs">
                  <div>
                    <span className="font-extrabold text-white text-sm mr-2">{memberName}</span>
                    <span className="text-gray-400 font-mono">{phoneNumber}</span>
                  </div>
                  {currentMemberData ? (
                    <span className="text-[11px] text-emerald-400 font-semibold bg-emerald-950/40 px-2.5 py-1 rounded-lg border border-emerald-500/20">
                      {handicap}
                    </span>
                  ) : (
                    <span className="text-[10px] text-amber-300 font-bold bg-amber-500/20 px-2.5 py-1 rounded-lg border border-amber-500/40">
                      🔒 미등록 회원
                    </span>
                  )}
                </div>

                {currentMemberData ? (
                  <div className="bg-emerald-950/30 border border-emerald-500/30 rounded-xl p-2.5 flex items-center justify-between text-xs">
                    <div className="flex items-center gap-1.5 text-emerald-300">
                      <Award className="w-3.5 h-3.5 text-emerald-400" />
                      <span className="font-bold text-[11px]">수강권 잔여:</span>
                      <span className="font-extrabold text-white">{remainingCount}회</span>
                      <span className="text-[10px] text-gray-400 font-sans">(총 {totalAllowedLessons}회 중 {completedCount}회 완주)</span>
                    </div>
                    <span className="text-[10px] font-bold text-emerald-400 bg-emerald-500/20 px-2 py-0.5 rounded-md">
                      {currentPassIndex}차 {currentSessionInPass}/10
                    </span>
                  </div>
                ) : (
                  <div className="bg-amber-500/10 border border-amber-500/30 rounded-xl p-3 text-amber-200 text-xs space-y-1">
                    <div className="flex items-center gap-1.5 font-bold text-amber-300">
                      <AlertTriangle className="w-4 h-4 text-amber-400" />
                      <span>프로 회원 등록 필요</span>
                    </div>
                    <p className="text-[11px] text-amber-100/90 leading-relaxed">
                      담당 프로님이 <strong>회원 관리</strong>에서 수강권을 등록하신 후 레슨 예약을 이용하실 수 있습니다. 프로님께 등록을 문의해 주세요.
                    </p>
                  </div>
                )}
              </div>
            ) : (
              /* Profile Input Fields */
              <div className="space-y-2.5 pt-1">
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-[11px] font-bold text-gray-300 mb-1">성함</label>
                    <input
                      type="text"
                      required
                      value={memberName}
                      onChange={e => setMemberName(e.target.value)}
                      placeholder="예: 홍길동"
                      className="w-full px-3 py-2 bg-black/50 border border-white/10 rounded-xl text-white font-bold placeholder-gray-500 focus:outline-none focus:border-emerald-500"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-gray-300 mb-1">연락처</label>
                    <input
                      type="tel"
                      value={phoneNumber}
                      onChange={e => {
                        const val = e.target.value.replace(/[^0-9]/g, '');
                        let res = val;
                        if (val.length > 3 && val.length <= 7) {
                          res = `${val.slice(0, 3)}-${val.slice(3)}`;
                        } else if (val.length > 7 && val.length < 11) {
                          res = `${val.slice(0, 3)}-${val.slice(3, 6)}-${val.slice(6)}`;
                        } else if (val.length >= 11) {
                          res = `${val.slice(0, 3)}-${val.slice(3, 7)}-${val.slice(7, 11)}`;
                        }
                        setPhoneNumber(res);
                      }}
                      placeholder="010-0000-0000"
                      className="w-full px-3 py-2 bg-black/50 border border-white/10 rounded-xl text-white font-mono placeholder-gray-500 focus:outline-none focus:border-emerald-500"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-[11px] font-bold text-gray-300 mb-1">골프 구력 / 타수</label>
                    <select
                      value={handicap}
                      onChange={e => setHandicap(e.target.value)}
                      className="w-full px-3 py-2 bg-black/50 border border-white/10 rounded-xl text-white focus:outline-none focus:border-emerald-500 text-[11px]"
                    >
                      {HANDICAP_LEVELS.map(lvl => (
                        <option key={lvl} value={lvl} className="bg-apple-dark">{lvl}</option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-gray-300 mb-1">조회 비밀번호 (4자리)</label>
                    <input
                      type="password"
                      inputMode="numeric"
                      maxLength={4}
                      value={memberPassword}
                      onChange={e => setMemberPassword(e.target.value.replace(/[^0-9]/g, ''))}
                      placeholder="숫자 4자리"
                      className="w-full px-3 py-2 bg-black/50 border border-white/10 rounded-xl text-white font-mono focus:outline-none focus:border-emerald-500"
                    />
                  </div>
                </div>

                {/* If editing & entered details but not registered */}
                {!currentMemberData && (memberName || phoneNumber) && (
                  <div className="bg-amber-500/10 border border-amber-500/30 rounded-xl p-3 text-amber-200 text-xs space-y-1">
                    <div className="flex items-center gap-1.5 font-bold text-amber-300">
                      <AlertTriangle className="w-4 h-4 text-amber-400" />
                      <span>회원 미등록 안내</span>
                    </div>
                    <p className="text-[11px] text-amber-100/90 leading-relaxed">
                      프로님이 먼저 [회원 관리]에 성함(<strong>{memberName || '미입력'}</strong>)과 연락처(<strong>{phoneNumber || '미입력'}</strong>)를 등록해 주셔야 온라인 레슨 예약이 가능합니다.
                    </p>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Card 2: Lesson Instructor & Category Chips */}
          <div className="glass-panel p-4 rounded-2xl border border-white/10 space-y-3">
            <div className="flex items-center justify-between">
              <label className="text-xs font-bold text-white flex items-center gap-1.5">
                <Trophy className="w-4 h-4 text-emerald-400" /> 레슨 프로그램 선택
              </label>
              {counselors.length > 1 && (
                <select
                  value={selectedCounselorId}
                  onChange={e => setSelectedCounselorId(e.target.value)}
                  className="px-2.5 py-1 bg-black/50 border border-white/10 rounded-lg text-white text-[11px] font-bold focus:outline-none focus:border-emerald-500"
                >
                  {counselors.map(c => (
                    <option key={c.id} value={c.id} className="bg-apple-dark">{c.name.includes('프로') ? c.name : `${c.name} 프로`}</option>
                  ))}
                </select>
              )}
            </div>

            {/* Quick Category Chips */}
            <div className="grid grid-cols-2 gap-2">
              {LESSON_CATEGORIES.map(cat => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setCategory(cat)}
                  className={clsx(
                    "p-2.5 rounded-xl text-left border transition-all text-xs font-bold flex items-center justify-between",
                    category === cat
                      ? "bg-emerald-500/20 border-emerald-500 text-white shadow-[0_0_12px_rgba(16,185,129,0.25)]"
                      : "bg-black/30 border-white/10 text-gray-400 hover:bg-white/5 hover:text-white"
                  )}
                >
                  <span className="truncate">{cat}</span>
                  {category === cat && <Check className="w-3.5 h-3.5 text-emerald-400 shrink-0 ml-1" />}
                </button>
              ))}
            </div>

            {/* Optional note input */}
            <div>
              <input
                type="text"
                value={summary}
                onChange={e => setSummary(e.target.value)}
                placeholder="스윙 고민거리 / 전달 요청사항 (선택 입력)"
                className="w-full px-3 py-2 bg-black/40 border border-white/10 rounded-xl text-white text-[11px] focus:outline-none focus:border-emerald-500"
              />
            </div>
          </div>

          {/* Card 3: Date & Slot Matrix */}
          <div className="glass-panel p-4 rounded-2xl border border-white/10 space-y-3">
            <div className="flex items-center justify-between">
              <label className="text-xs font-bold text-white flex items-center gap-1.5">
                <Calendar className="w-4 h-4 text-emerald-400" /> 날짜 & 시간 선택 (30분 레슨)
              </label>
              <span className="text-[10px] text-emerald-400 font-semibold">
                담당: {activeCounselorObj?.name ? (activeCounselorObj.name.includes('프로') ? activeCounselorObj.name : `${activeCounselorObj.name} 프로`) : '박상수 프로'}
              </span>
            </div>

            {/* Date Quick Presets (3-column layout) */}
            <div className="grid grid-cols-3 gap-2">
              {[
                { title: '오늘', dateStr: format(today, 'yyyy-MM-dd'), dateObj: today },
                { title: '내일', dateStr: format(tomorrow, 'yyyy-MM-dd'), dateObj: tomorrow },
                { title: '모레', dateStr: format(dayAfterTomorrow, 'yyyy-MM-dd'), dateObj: dayAfterTomorrow }
              ].map(preset => {
                const formattedShort = safeFormat(preset.dateStr, 'yy-MM-dd');
                const isSelected = selectedDate === preset.dateStr;
                return (
                  <button
                    key={preset.dateStr}
                    type="button"
                    onClick={() => setSelectedDate(preset.dateStr)}
                    className={clsx(
                      "py-2 px-1 rounded-xl text-center border transition-all flex flex-col items-center justify-center gap-0.5",
                      isSelected
                        ? "bg-emerald-500 text-black border-emerald-400 shadow-[0_0_12px_rgba(16,185,129,0.3)] font-bold"
                        : "bg-black/40 text-gray-300 border-white/10 hover:border-white/30"
                    )}
                  >
                    <span className="text-[10px] opacity-80">{preset.title}</span>
                    <span className="font-mono text-xs font-extrabold tracking-tight">{formattedShort}</span>
                  </button>
                );
              })}
            </div>

            {/* Custom Date Selection Button Triggering Custom Modal */}
            <button
              type="button"
              onClick={() => setIsDatePickerOpen(true)}
              className="w-full flex items-center justify-between px-3.5 py-2.5 bg-black/60 border border-emerald-500/30 rounded-xl text-white hover:border-emerald-500/60 transition-colors cursor-pointer"
            >
              <div className="flex items-center gap-2">
                <Calendar className="w-4 h-4 text-emerald-400 shrink-0" />
                <span className="text-xs font-bold text-gray-300">선택 날짜:</span>
                <span className="text-xs sm:text-sm font-extrabold text-emerald-400 font-mono tracking-tight">
                  {safeFormat(selectedDate, 'yy-MM-dd')} ({getKoreanDayOfWeek(selectedDate)})
                </span>
              </div>
              <div className="flex items-center gap-1 text-[11px] text-emerald-400 font-semibold bg-emerald-950/60 px-2.5 py-1 rounded-lg border border-emerald-500/30 shrink-0">
                <span>달력 변경</span>
                <ChevronRight className="w-3.5 h-3.5" />
              </div>
            </button>

            {/* 30-min Time Slots Grid */}
            <div className="pt-2">
              <div className="text-[11px] text-gray-400 mb-2 flex items-center justify-between">
                <span>원하시는 초록색 시간 슬롯을 클릭하세요:</span>
                <span className="text-emerald-400 font-bold font-mono text-xs">
                  {safeFormat(selectedDate, 'yy-MM-dd')} ({getKoreanDayOfWeek(selectedDate)})
                </span>
              </div>

              <div className="grid grid-cols-3 sm:grid-cols-4 gap-2">
                {slotStatusList.map(slot => (
                  <button
                    key={slot.time}
                    type="button"
                    disabled={!slot.isAvailable}
                    onClick={() => {
                      if (!currentMemberData) {
                        alert(`⚠️ [예약 접속 불가]\n\n담당 프로님이 '회원 관리' 메뉴에서 회원(수강권)을 먼저 등록해 주셔야 온라인 레슨 예약을 이용하실 수 있습니다.\n\n- 입력 정보: ${memberName || '성함미입력'} (${phoneNumber || '연락처미입력'})\n\n담당 프로님께 회원 등록을 요청해 주세요.`);
                        setIsEditingProfile(true);
                        return;
                      }
                      setSelectedTime(slot.time);
                      setConfirmingSlot({ date: selectedDate, time: slot.time });
                    }}
                    className={clsx(
                      "p-2.5 rounded-xl text-center border transition-all flex flex-col items-center justify-center gap-0.5",
                      slot.isAvailable
                        ? "bg-emerald-950/40 text-emerald-300 border-emerald-500/40 hover:bg-emerald-500/20 hover:scale-105 shadow-[0_0_8px_rgba(16,185,129,0.15)] cursor-pointer"
                        : "bg-black/40 text-gray-600 border-white/5 cursor-not-allowed opacity-50"
                    )}
                  >
                    <span className="font-mono font-extrabold text-xs">
                      {slot.time} ~ {slot.endTime}
                    </span>
                    <span className={clsx(
                      "text-[10px] font-bold px-2 py-0.2 rounded-full",
                      slot.isAvailable ? "bg-emerald-500/20 text-emerald-400 border border-emerald-500/30" : "text-gray-600"
                    )}>
                      {slot.isAvailable ? '⚡ 예약가능' : '마감'}
                    </span>
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Instant Confirmation Modal (Vertically Centered) */}
      {confirmingSlot && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-md flex items-center justify-center p-3 sm:p-4 animate-fade-in">
          <div className="bg-apple-gray border border-white/10 rounded-3xl shadow-2xl w-full max-w-md p-5 space-y-3.5 my-auto max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-white/10 pb-3">
              <div className="flex items-center gap-2 text-emerald-400">
                <Zap className="w-5 h-5 fill-current" />
                <h3 className="font-extrabold text-white text-base">레슨 예약 신청 확인</h3>
              </div>
              <button
                type="button"
                onClick={() => setConfirmingSlot(null)}
                className="text-gray-400 hover:text-white p-1.5 rounded-lg hover:bg-white/10 text-sm font-bold"
              >
                ✕
              </button>
            </div>

            {/* Reserved Slot Summary */}
            <div className="bg-black/50 rounded-2xl p-3.5 border border-white/10 space-y-1.5 text-xs">
              <div className="flex justify-between items-center">
                <span className="text-gray-400">레슨 일시</span>
                <span className="font-extrabold text-emerald-300 text-sm font-mono">
                  {safeFormat(confirmingSlot.date, 'yy-MM-dd')} ({getKoreanDayOfWeek(confirmingSlot.date)}) {confirmingSlot.time} ~ {format(addMinutes(new Date(`${confirmingSlot.date}T${confirmingSlot.time}:00`), 30), 'HH:mm')}
                </span>
              </div>

              <div className="flex justify-between items-center">
                <span className="text-gray-400">담당 프로</span>
                <span className="font-bold text-white">{activeCounselorObj?.name ? (activeCounselorObj.name.includes('프로') ? activeCounselorObj.name : `${activeCounselorObj.name} 프로`) : '박상수 프로'}</span>
              </div>

              <div className="flex justify-between items-center">
                <span className="text-gray-400">레슨 프로그램</span>
                <span className="font-bold text-emerald-400">{category}</span>
              </div>
            </div>

            {/* Applicant Information Inputs */}
            <div className="bg-black/40 rounded-2xl p-3.5 border border-white/10 space-y-2.5 text-xs">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-emerald-400 flex items-center gap-1.5">
                  <User className="w-3.5 h-3.5" /> 예약자 정보 확인 및 입력
                </span>
                <span className="text-[10px] text-gray-400">(자동 저장)</span>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-[10px] font-bold text-gray-300 mb-1">성함 <span className="text-red-400">*</span></label>
                  <input
                    type="text"
                    required
                    value={memberName}
                    onChange={e => setMemberName(e.target.value)}
                    placeholder="홍길동"
                    className="w-full px-2.5 py-2 bg-black/60 border border-white/10 rounded-xl text-white font-bold text-xs placeholder-gray-600 focus:outline-none focus:border-emerald-500"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-bold text-gray-300 mb-1">연락처 <span className="text-red-400">*</span></label>
                  <input
                    type="tel"
                    required
                    value={phoneNumber}
                    onChange={e => {
                      const val = e.target.value.replace(/[^0-9]/g, '');
                      let res = val;
                      if (val.length > 3 && val.length <= 7) {
                        res = `${val.slice(0, 3)}-${val.slice(3)}`;
                      } else if (val.length > 7 && val.length < 11) {
                        res = `${val.slice(0, 3)}-${val.slice(3, 6)}-${val.slice(6)}`;
                      } else if (val.length >= 11) {
                        res = `${val.slice(0, 3)}-${val.slice(3, 7)}-${val.slice(7, 11)}`;
                      }
                      setPhoneNumber(res);
                    }}
                    placeholder="010-0000-0000"
                    className="w-full px-2.5 py-2 bg-black/60 border border-white/10 rounded-xl text-white font-mono text-xs placeholder-gray-600 focus:outline-none focus:border-emerald-500"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-[10px] font-bold text-gray-300 mb-1">골프 구력 / 타수</label>
                  <select
                    value={handicap}
                    onChange={e => setHandicap(e.target.value)}
                    className="w-full px-2 py-2 bg-black/60 border border-white/10 rounded-xl text-white text-[10px] focus:outline-none focus:border-emerald-500"
                  >
                    {HANDICAP_LEVELS.map(lvl => (
                      <option key={lvl} value={lvl} className="bg-apple-dark">{lvl}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[10px] font-bold text-gray-300 mb-1">조회 비밀번호(4자리)</label>
                  <input
                    type="password"
                    inputMode="numeric"
                    maxLength={4}
                    value={memberPassword}
                    onChange={e => setMemberPassword(e.target.value.replace(/[^0-9]/g, ''))}
                    placeholder="1234"
                    className="w-full px-2.5 py-2 bg-black/60 border border-white/10 rounded-xl text-white font-mono text-xs placeholder-gray-600 focus:outline-none focus:border-emerald-500"
                  />
                </div>
              </div>
            </div>

            <div className="flex gap-2.5 pt-1">
              <button
                type="button"
                onClick={() => setConfirmingSlot(null)}
                className="flex-1 py-3 bg-white/10 hover:bg-white/20 text-gray-300 font-bold rounded-xl text-xs transition-colors"
              >
                취소
              </button>

              <button
                type="button"
                disabled={isProcessing}
                onClick={() => handleQuickSubmit(confirmingSlot.date, confirmingSlot.time)}
                className="flex-2 py-3 bg-emerald-500 hover:bg-emerald-400 text-black font-extrabold rounded-xl text-xs transition-all shadow-[0_0_20px_rgba(16,185,129,0.4)] flex items-center justify-center gap-1.5"
              >
                <Zap className="w-4 h-4 fill-black" />
                <span>{isProcessing ? '신청 중...' : '⚡ 레슨 예약 완료'}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Custom Date Picker Modal */}
      {isDatePickerOpen && (
        <div className="fixed inset-0 z-[120] bg-black/80 backdrop-blur-md flex items-center justify-center p-4 animate-fade-in">
          <div className="glass-panel w-full max-w-sm p-5 space-y-4 border border-emerald-500/30 rounded-3xl shadow-2xl bg-black/90">
            <div className="flex items-center justify-between border-b border-white/10 pb-3">
              <div className="flex items-center gap-2 text-emerald-400 font-bold text-sm">
                <Calendar className="w-4 h-4" />
                <span>레슨 예약 날짜 선택</span>
              </div>
              <button
                type="button"
                onClick={() => setIsDatePickerOpen(false)}
                className="text-gray-400 hover:text-white p-1 rounded-lg hover:bg-white/10 text-sm font-bold"
              >
                ✕
              </button>
            </div>

            {/* Quick Step Controls (-1일, 오늘, +1일) */}
            <div className="flex items-center justify-between bg-white/5 p-2 rounded-2xl border border-white/10">
              <button
                type="button"
                onClick={() => {
                  const prev = addDays(safeDate(selectedDate), -1);
                  setSelectedDate(format(prev, 'yyyy-MM-dd'));
                }}
                className="px-3 py-1.5 bg-white/5 hover:bg-white/10 rounded-xl text-gray-300 font-bold text-xs"
              >
                ◀ 이전날
              </button>
              <button
                type="button"
                onClick={() => setSelectedDate(todayStr)}
                className="px-3 py-1.5 bg-emerald-500/20 hover:bg-emerald-500/30 text-emerald-300 border border-emerald-500/30 rounded-xl font-extrabold text-xs"
              >
                오늘({safeFormat(todayStr, 'MM/dd')})
              </button>
              <button
                type="button"
                onClick={() => {
                  const next = addDays(safeDate(selectedDate), 1);
                  setSelectedDate(format(next, 'yyyy-MM-dd'));
                }}
                className="px-3 py-1.5 bg-white/5 hover:bg-white/10 rounded-xl text-gray-300 font-bold text-xs"
              >
                다음날 ▶
              </button>
            </div>

            {/* Direct Input */}
            <div className="space-y-1.5">
              <label className="block text-[11px] font-bold text-gray-400">달력에서 직접 날짜 지정:</label>
              <input
                type="date"
                value={selectedDate}
                onChange={e => {
                  if (e.target.value) {
                    setSelectedDate(e.target.value);
                  }
                }}
                className="w-full px-3.5 py-2.5 bg-black/80 border border-emerald-500/40 rounded-xl text-emerald-300 font-mono text-sm font-bold focus:outline-none focus:border-emerald-400 cursor-pointer"
              />
            </div>

            {/* Upcoming 14 Days List */}
            <div className="space-y-1.5">
              <label className="block text-[11px] font-bold text-gray-400">향후 2주간 빠른 선택:</label>
              <div className="grid grid-cols-2 gap-2 max-h-48 overflow-y-auto custom-scrollbar pr-1">
                {Array.from({ length: 14 }).map((_, idx) => {
                  const d = addDays(today, idx);
                  const dStr = format(d, 'yyyy-MM-dd');
                  const isSelected = selectedDate === dStr;
                  const dayOfWeek = getKoreanDayOfWeek(dStr);
                  const isWeekend = dayOfWeek === '토' || dayOfWeek === '일';

                  return (
                    <button
                      key={dStr}
                      type="button"
                      onClick={() => {
                        setSelectedDate(dStr);
                        setIsDatePickerOpen(false);
                      }}
                      className={clsx(
                        "px-3 py-2 rounded-xl text-xs font-bold border transition-all flex items-center justify-between",
                        isSelected
                          ? "bg-emerald-500 text-black border-emerald-400 shadow-[0_0_10px_rgba(16,185,129,0.3)]"
                          : "bg-white/5 border-white/10 hover:border-emerald-500/30 text-gray-200"
                      )}
                    >
                      <span>{safeFormat(dStr, 'MM월 dd일')} ({dayOfWeek})</span>
                      {isSelected ? (
                        <Check className="w-3.5 h-3.5 text-black" />
                      ) : (
                        <span className={clsx("text-[10px]", isWeekend ? "text-amber-400" : "text-gray-500")}>
                          {idx === 0 ? '오늘' : idx === 1 ? '내일' : ''}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>

            <button
              type="button"
              onClick={() => setIsDatePickerOpen(false)}
              className="w-full py-3 bg-emerald-500 hover:bg-emerald-400 text-black font-extrabold text-xs rounded-xl shadow-[0_0_15px_rgba(16,185,129,0.3)]"
            >
              선택한 날짜로 확인 ({safeFormat(selectedDate, 'yy-MM-dd')} {getKoreanDayOfWeek(selectedDate)})
            </button>
          </div>
        </div>
      )}

      {/* Toast notification */}
      {toastMessage && (
        <div className="fixed top-10 left-1/2 -translate-x-1/2 bg-emerald-400 text-black px-6 py-3 rounded-full text-xs font-extrabold shadow-[0_0_30px_rgba(16,185,129,0.4)] animate-fade-in-up whitespace-nowrap z-50 flex items-center gap-2">
          <Zap className="w-4 h-4 fill-black" />
          <span>{toastMessage}</span>
        </div>
      )}
    </div>
  );
};

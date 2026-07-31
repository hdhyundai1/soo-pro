import { safeFormat } from '../utils/safeDate';
import { safeDate } from '../utils/safeDate';
import React, { useState, useEffect, useMemo } from 'react';
import FullCalendar from '@fullcalendar/react';
import dayGridPlugin from '@fullcalendar/daygrid';
import timeGridPlugin from '@fullcalendar/timegrid';
import interactionPlugin from '@fullcalendar/interaction';
import { useAuthStore } from '../store/authStore';
import { Calendar as CalendarIcon, User, X, Plus, Clock } from 'lucide-react';
import { LESSON_CATEGORIES, GOLF_INSTRUCTORS, HANDICAP_LEVELS } from '../constants';
import { useScheduleStore } from '../store/scheduleStore';
import { useTicketStore } from '../store/ticketStore';
import { useCounselorStore } from '../store/counselorStore';

import { useFirestore } from '../hooks/useFirestore';
import { format, addMinutes } from 'date-fns';
import { TicketDetailModal } from '../components/TicketDetailModal';
import { QuickBookingModal } from '../components/QuickBookingModal';
import { Zap } from 'lucide-react';
import { LessonBooking } from '../types';
import clsx from 'clsx';

const TIME_OPTIONS = [
  "06:00", "06:30", "07:00", "07:30", "08:00", "08:30", "09:00", "09:30",
  "10:00", "10:30", "11:00", "11:30", "12:00", "12:30", "13:00", "13:30",
  "14:00", "14:30", "15:00", "15:30", "16:00", "16:30", "17:00", "17:30",
  "18:00", "18:30", "19:00", "19:30", "20:00", "20:30", "21:00", "21:30",
  "22:00", "22:30"
];

export const ScheduleManager = () => {
  const { role, user } = useAuthStore();
  const counselors = useCounselorStore(state => state.counselors);
  const { addTicket, deleteTicket, addEventToDB, removeEventFromDB, updateEventInDB } = useFirestore();
  const [selectedCounselorId, setSelectedCounselorId] = useState<string>(role === 'counselor' && user?.uid ? user.uid : 'all');
  const { events } = useScheduleStore();
  const { tickets } = useTicketStore();

  const [selectedTicket, setSelectedTicket] = useState<LessonBooking | null>(null);

  // Schedule / Off event creation modal state
  const [isEventModalOpen, setIsEventModalOpen] = useState(false);
  const [pendingEventRange, setPendingEventRange] = useState<any>(null);
  const [eventType, setEventType] = useState('레슨 휴무 (개인 일정)');
  const [eventTitle, setEventTitle] = useState('');
  const [eventStartTime, setEventStartTime] = useState('09:00');
  const [eventEndTime, setEventEndTime] = useState('09:30');
  const [isAllDay, setIsAllDay] = useState(false);

  // View/Delete Event modal state
  const [isViewEventModalOpen, setIsViewEventModalOpen] = useState(false);
  const [selectedEventDetails, setSelectedEventDetails] = useState<any>(null);
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [performanceText, setPerformanceText] = useState('');

  // New Lesson Booking Modal state (Replaces Emergency Walk-in)
  const [isNewBookingModalOpen, setIsNewBookingModalOpen] = useState(false);
  const [memberWorkerName, setMemberWorkerName] = useState('');
  const [memberPhone, setMemberPhone] = useState('010-');
  const [memberHandicap, setMemberHandicap] = useState(HANDICAP_LEVELS[0]);
  const [bookingCategory, setBookingCategory] = useState(LESSON_CATEGORIES[0]);
  const [bookingCounselor, setBookingCounselor] = useState('pro_park');
  const [bookingTime, setBookingTime] = useState('');

  const [isMobile, setIsMobile] = useState(window.innerWidth < 768);

  useEffect(() => {
    if (counselors.length > 0 && !bookingCounselor) {
      const activeCounselor = counselors.find(c => !c.isRetired);
      if (activeCounselor) {
        setBookingCounselor(activeCounselor.id);
      }
    }
  }, [counselors, bookingCounselor]);

  useEffect(() => {
    const handleResize = () => setIsMobile(window.innerWidth < 768);
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  const handleEventClick = (clickInfo: any) => {
    if (['레슨', '예약'].includes(clickInfo.event.extendedProps.type)) {
      const ticket = tickets.find(t => t.id === clickInfo.event.id);
      if (ticket) {
        setSelectedTicket(ticket as any);
        return;
      }
    }

    setSelectedEventDetails({
      id: clickInfo.event.id,
      title: clickInfo.event.title,
      startStr: clickInfo.event.startStr,
      endStr: clickInfo.event.endStr,
      extendedProps: clickInfo.event.extendedProps
    });
    setPerformanceText(clickInfo.event.extendedProps.performanceDetail || '');
    setIsViewEventModalOpen(true);
  };

  const handleDeleteEvent = () => {
    setShowDeleteConfirm(true);
  };

  const executeDelete = async () => {
    if (selectedEventDetails) {
      const isTicket = tickets.some(t => t.id === selectedEventDetails.id);
      try {
        if (isTicket) {
          await deleteTicket(selectedEventDetails.id);
        }
        removeEventFromDB(selectedEventDetails.id);
        
        setIsViewEventModalOpen(false);
        setSelectedEventDetails(null);
        setShowDeleteConfirm(false);
      } catch (error) {
        console.error("Error deleting event:", error);
        alert("삭제 중 오류가 발생했습니다.");
      }
    }
  };

  const checkOverlap = (cId: string, start: Date, end: Date, excludeId?: string) => {
    // 1. Check local schedule events
    const overlapEvent = events.some(e => {
      if (e.counselorId !== cId && e.instructor_id !== cId) return false;
      if (excludeId && e.id === excludeId) return false;
      
      const eStart = safeDate(e.start);
      const eEnd = e.end ? safeDate(e.end) : addMinutes(eStart, 30);
      
      return start < eEnd && end > eStart;
    });

    // 2. Check lesson tickets assigned
    const overlapTicket = tickets.some(t => {
      const instId = (t as any).instructor_id || (t as any).counselor_id;
      if (instId !== cId) return false;
      if (t.status === '예약취소' || t.status === '노쇼') return false;
      if (excludeId && t.id === excludeId) return false;
      
      if (!t.reservation_time) return false;
      const tStart = safeDate(t.reservation_time);
      const tEnd = addMinutes(tStart, 30);
      
      return start < tEnd && end > tStart;
    });
    
    return overlapEvent || overlapTicket;
  };

  const handleDateSelect = (selectInfo: any) => {
    if ((role === 'admin' || role === 'sub-admin') && selectedCounselorId === 'all') {
      alert('일정을 등록할 프로(강사)를 먼저 상단에서 선택해주세요.');
      selectInfo.view.calendar.unselect();
      return;
    }
    
    const startDt = selectInfo.startStr;
    const endDt = selectInfo.endStr;
    const isAllDaySelection = selectInfo.allDay;
    
    setIsAllDay(isAllDaySelection);

    if (!isAllDaySelection) {
      const timePart = startDt.split('T')[1];
      if (timePart) {
        const sTime = timePart.substring(0, 5);
        setEventStartTime(sTime);
        const [h, m] = sTime.split(':').map(Number);
        const endDtObj = addMinutes(new Date(2000, 0, 1, h, m), 30);
        setEventEndTime(format(endDtObj, 'HH:mm'));
      }
    } else {
      setEventStartTime('09:00');
      setEventEndTime('18:00');
    }

    setPendingEventRange({
      startStr: startDt.split('T')[0],
      rawStart: startDt,
      rawEnd: endDt,
      calendarApi: selectInfo.view.calendar
    });
    setEventType('레슨 휴무 (개인 일정)');
    setEventTitle('');
    setIsEventModalOpen(true);
  };

  const submitEvent = () => {
    let finalTitle = eventTitle.trim();
    if (eventType === '08:00~17:30 레슨 휴무' || eventType === '08:00~18:00 레슨 휴무') {
      finalTitle = '08:00 ~ 17:30 레슨 휴무';
    } else if (eventType === '레슨 휴무 (개인 일정)') {
      finalTitle = '레슨 휴무 (개인 일정)';
    } else if (eventType === '연차') {
      finalTitle = '연차 (종일 휴무)';
    } else if (!finalTitle) {
      finalTitle = eventType;
    }
    
    if (!pendingEventRange) return;
    
    const cId = selectedCounselorId === 'all' 
      ? (role === 'counselor' && user?.uid ? user.uid : 'pro_park')
      : selectedCounselorId;
    
    let finalStartStr, finalEndStr;
    let checkStart, checkEnd;

    const baseDate = pendingEventRange.startStr;

    if (isAllDay) {
      finalStartStr = baseDate;
      finalEndStr = format(addMinutes(new Date(baseDate + 'T00:00:00'), 24 * 60), 'yyyy-MM-dd');
      checkStart = new Date(baseDate + 'T00:00:00');
      checkEnd = new Date(baseDate + 'T23:59:59'); 
    } else {
      finalStartStr = baseDate + 'T' + eventStartTime;
      finalEndStr = baseDate + 'T' + eventEndTime;
      checkStart = new Date(finalStartStr);
      checkEnd = new Date(finalEndStr);
    }

    if (checkStart >= checkEnd) {
      alert("종료 시간이 시작 시간보다 빠를 수 없습니다.");
      return;
    }

    if (checkOverlap(cId, checkStart, checkEnd)) {
      alert("선택하신 시간에 이미 레슨 예약 또는 등록된 일정이 있습니다.");
      return;
    }

    addEventToDB({
      id: Date.now().toString(),
      counselorId: cId,
      instructor_id: cId,
      title: finalTitle,
      start: finalStartStr,
      end: finalEndStr,
      type: eventType
    });
    
    pendingEventRange.calendarApi.unselect();
    setIsEventModalOpen(false);
    setPendingEventRange(null);
  };

  const cancelEvent = () => {
    if (pendingEventRange) {
      pendingEventRange.calendarApi.unselect();
    }
    setIsEventModalOpen(false);
    setPendingEventRange(null);
  };

  const handleNewBookingSubmit = async () => {
    if (!memberWorkerName.trim()) {
      alert('회원 성함을 입력해주세요.');
      return;
    }
    
    const ticketId = 'manual-' + Date.now();
    const now = bookingTime ? safeDate(bookingTime) : new Date();
    const endNow = addMinutes(now, 30);
    
    const newTicket: Omit<LessonBooking, "id"> = {
      member_id: ticketId,
      member_name: memberWorkerName.trim(),
      phone_number: memberPhone,
      handicap: memberHandicap,
      category: bookingCategory,
      status: '예약확정',
      summary: '현장/직접 레슨 예약 접수',
      reservation_time: now.toISOString(),
      reservation_end_time: endNow.toISOString(),
      instructor_id: bookingCounselor || 'pro_park',
      created_at: new Date().toISOString()
    };

    await addTicket(newTicket);
    
    setIsNewBookingModalOpen(false);
    setMemberWorkerName('');
    setMemberPhone('010-');
    alert('신규 레슨 예약이 추가되었습니다.');
  };

  const filteredEvents = useMemo(() => {
    // Convert Tickets to Calendar Event Format
    const ticketEvents = tickets
      .filter(t => t.status !== '예약취소')
      .map(t => {
        const instId = (t as any).instructor_id || (t as any).counselor_id || 'pro_park';
        const instInfo = counselors.find(c => c.id === instId);
        const cName = instInfo ? instInfo.name : '박상수 프로';
        const startIso = t.reservation_time ? safeFormat(t.reservation_time, "yyyy-MM-dd'T'HH:mm:ss") : undefined;
        let endIso = t.reservation_end_time ? safeFormat(t.reservation_end_time, "yyyy-MM-dd'T'HH:mm:ss") : undefined;
        
        if (startIso && !endIso) {
          const sDate = safeDate(startIso);
          endIso = safeFormat(addMinutes(sDate, 30), "yyyy-MM-dd'T'HH:mm:ss");
        }

        const isPending = t.status === '예약대기';
        const lessonDetail = t.category || t.summary || '레슨';
        const titleText = isPending 
          ? `[대기] ${t.member_name} - ${lessonDetail}`
          : `${t.member_name} - ${lessonDetail}`;

        return {
          id: t.id,
          title: titleText,
          start: startIso,
          end: endIso,
          backgroundColor: isPending ? '#f59e0b' : '#10b981',
          borderColor: isPending ? '#d97706' : '#059669',
          textColor: '#ffffff',
          counselorId: instId,
          type: '레슨',
          isTicket: true,
          memberName: t.member_name,
          category: t.category,
          summary: t.summary,
          isPending: isPending,
          detailTitle: `${t.member_name} 회원님 (${lessonDetail})`,
          counselorName: cName
        };
      });

    // Schedule Events
    const customEvents = events.map(e => {
      const instId = e.counselorId || e.instructor_id || 'pro_park';
      const instInfo = counselors.find(c => c.id === instId);
      const cName = instInfo ? instInfo.name : '박상수 프로';

      let bg = '#3b82f6';
      let border = '#2563eb';

      if (e.type === '레슨 휴무 (개인 일정)' || e.type === '08:00~17:30 레슨 휴무' || e.type === '08:00~18:00 레슨 휴무' || e.type === '연차' || e.type?.includes('휴무') || e.title?.includes('휴무')) {
        bg = '#ef4444';
        border = '#dc2626';
      } else if (e.type === '대회 / 행사') {
        bg = '#8b5cf6';
        border = '#7c3aed';
      }

      return {
        ...e,
        backgroundColor: bg,
        borderColor: border,
        textColor: '#ffffff',
        counselorId: instId,
        detailTitle: e.title,
        counselorName: cName
      };
    });

    const combined = [...ticketEvents, ...customEvents];

    if (selectedCounselorId === 'all') {
      return combined;
    }

    return combined.filter(e => e.counselorId === selectedCounselorId);
  }, [events, tickets, selectedCounselorId, counselors]);

  return (
    <div className="flex flex-col h-full gap-4">
      {/* Header and Controls */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-apple-gray/50 p-3 md:p-4 rounded-2xl border border-apple-border">
        <div className="flex items-center gap-3">
          <h2 className="text-lg md:text-2xl font-bold text-gradient tracking-tight whitespace-nowrap">레슨 스케줄 관리</h2>
          <button
            onClick={() => {
              setIsNewBookingModalOpen(true);
            }}
            className="px-3 py-1.5 bg-emerald-500 hover:bg-emerald-400 text-black font-extrabold rounded-xl text-xs transition-all flex items-center gap-1.5 shadow-[0_0_15px_rgba(16,185,129,0.3)] whitespace-nowrap"
          >
            <Zap className="w-4 h-4 fill-black" />
            <span>⚡ 간편 레슨 예약</span>
          </button>
        </div>

        <div className="flex items-center gap-2">
          {(role === 'admin' || role === 'sub-admin') && counselors.length > 1 && (
            <div className="flex items-center gap-2 w-full sm:w-auto">
              <User className="w-4 h-4 text-emerald-400 shrink-0" />
              <select
                value={selectedCounselorId}
                onChange={e => setSelectedCounselorId(e.target.value)}
                className="bg-black/50 border border-white/10 rounded-xl px-3 py-1.5 text-xs text-white focus:outline-none focus:border-emerald-500 w-full sm:w-auto"
              >
                <option value="all">전체 강사 / 프로</option>
                {counselors.map(c => (
                  <option key={c.id} value={c.id}>{c.name.includes('프로') ? c.name : `${c.name} 프로`} ({c.title || '강사'})</option>
                ))}
              </select>
            </div>
          )}
        </div>
      </div>

      {/* Calendar Area */}
      <div className="flex-1 glass-panel p-2 sm:p-4 rounded-2xl border border-white/10 overflow-x-auto relative flex flex-col min-h-[500px]">
        <div className="flex-1 w-full h-full apple-calendar min-w-[300px]">
          <FullCalendar
            plugins={[dayGridPlugin, timeGridPlugin, interactionPlugin]}
            initialView={isMobile ? "timeGridDay" : "timeGridWeek"}
            headerToolbar={{
              left: 'prev,next today',
              center: 'title',
              right: 'timeGridDay,timeGridWeek,dayGridMonth'
            }}
            selectable={true}
            selectMirror={true}
            dayMaxEvents={true}
            weekends={true}
            events={filteredEvents}
            select={handleDateSelect}
            eventClick={handleEventClick}
            slotMinTime="08:00:00"
            slotMaxTime="21:00:00"
            slotDuration="00:30:00"
            allDaySlot={false}
            locale="ko"
            height="auto"
            displayEventTime={false}
            eventContent={(eventInfo) => {
              const viewType = eventInfo.view.type;
              const isDayView = viewType === 'timeGridDay' || viewType === 'dayGridDay';
              const props = eventInfo.event.extendedProps;

              let text = '';
              if (props?.isTicket || props?.type === '레슨' || props?.memberName) {
                const name = props?.memberName || eventInfo.event.title.split('-')[0].replace(/\[.*?\]/g, '').trim();
                const lessonDetail = props?.category || props?.summary || '';
                const pendingTag = props?.isPending ? '[대기] ' : '';

                if (isDayView) {
                  text = lessonDetail ? `${pendingTag}${name} (${lessonDetail})` : `${pendingTag}${name}`;
                } else {
                  text = `${pendingTag}${name}`;
                }
              } else {
                text = eventInfo.event.title;
              }

              return (
                <div className="px-1 py-0.5 text-xs font-bold leading-tight truncate overflow-hidden whitespace-nowrap" title={text}>
                  {text}
                </div>
              );
            }}
            slotLabelFormat={{
              hour: '2-digit',
              minute: '2-digit',
              hour12: false
            }}
          />
        </div>
      </div>

      {/* View Event Modal */}
      {isViewEventModalOpen && selectedEventDetails && (
        <div className="fixed top-0 left-0 w-full h-[100dvh] bg-black/60 backdrop-blur-sm flex items-center justify-center z-50 p-4">
          <div className="bg-apple-gray/90 border border-apple-border rounded-2xl shadow-2xl w-full max-w-sm overflow-hidden animate-fade-in-up">
            <div className="px-6 py-4 border-b border-white/10 flex justify-between items-center">
              <h3 className="font-semibold text-white">일정 상세</h3>
              <button onClick={() => setIsViewEventModalOpen(false)} className="text-gray-400 hover:text-white transition-colors">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-6">
              <div className="mb-4">
                <label className="block text-xs text-gray-400 mb-1">일정 구분</label>
                <div className="text-white text-lg font-medium">[{selectedEventDetails.extendedProps?.type || '일정'}] {selectedEventDetails.extendedProps?.counselorName}</div>
              </div>
              <div className="mb-4">
                <label className="block text-xs text-gray-400 mb-1">상세 내용</label>
                <div className="text-white text-base">{selectedEventDetails.extendedProps?.detailTitle || selectedEventDetails.title}</div>
              </div>
              <div className="mb-6">
                <label className="block text-xs text-gray-400 mb-1">시간</label>
                <div className="text-white text-sm">
                  {safeFormat(selectedEventDetails.startStr, 'yyyy.MM.dd HH:mm')} - {safeFormat(selectedEventDetails.endStr || selectedEventDetails.startStr, 'HH:mm')}
                </div>
              </div>

              {!['레슨 휴무 (개인 일정)', '연차', '레슨'].includes(selectedEventDetails.extendedProps?.type) && (
                <div className="mb-6">
                  <label className="block text-xs text-gray-400 mb-2">참고 및 메모</label>
                  {(role === 'admin' || role === 'sub-admin' || user?.uid === selectedEventDetails.extendedProps?.counselorId) ? (
                    <textarea
                      value={performanceText}
                      onChange={(e) => setPerformanceText(e.target.value)}
                      className="w-full bg-black/30 border border-white/10 rounded-xl px-4 py-3 text-white focus:outline-none focus:border-emerald-500 transition-colors text-sm min-h-[100px] resize-y"
                      placeholder="메모를 입력하세요."
                    />
                  ) : (
                    <div className="text-white text-sm whitespace-pre-wrap bg-black/20 p-4 rounded-xl border border-white/5 min-h-[100px]">
                      {performanceText || '등록된 메모가 없습니다.'}
                    </div>
                  )}
                </div>
              )}
              
              <div className="flex justify-end gap-3 pt-4 border-t border-white/10">
                {(role === 'admin' || role === 'sub-admin' || user?.uid === selectedEventDetails.extendedProps?.counselorId) && (
                  <button
                    onClick={handleDeleteEvent}
                    className="px-4 py-2 rounded-xl text-red-400 hover:bg-red-500/20 font-medium transition-colors"
                  >
                    삭제
                  </button>
                )}
                <button
                  onClick={() => setIsViewEventModalOpen(false)}
                  className="px-4 py-2 rounded-xl bg-white/10 text-white hover:bg-white/20 font-medium transition-colors"
                >
                  닫기
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Delete Confirmation Modal */}
      {showDeleteConfirm && (
        <div className="fixed top-0 left-0 w-full h-[100dvh] bg-black/80 backdrop-blur-sm flex items-center justify-center z-[60] p-4">
          <div className="bg-apple-gray/90 border border-apple-border rounded-2xl shadow-2xl w-full max-w-xs p-6 text-center animate-fade-in-up">
            <h3 className="text-base font-bold text-white mb-2">일정 삭제</h3>
            <p className="text-xs text-gray-400 mb-6">해당 일정을 삭제하시겠습니까?</p>
            <div className="flex gap-2">
              <button onClick={() => setShowDeleteConfirm(false)} className="flex-1 py-2 bg-white/10 rounded-xl text-xs font-bold text-gray-300">취소</button>
              <button onClick={executeDelete} className="flex-1 py-2 bg-red-500 rounded-xl text-xs font-bold text-white">삭제 확정</button>
            </div>
          </div>
        </div>
      )}

      {/* Off/Schedule Modal */}
      {isEventModalOpen && (
        <div className="fixed top-0 left-0 w-full h-[100dvh] bg-black/60 backdrop-blur-sm flex items-center justify-center z-50 p-4">
          <div className="bg-apple-gray/90 border border-apple-border rounded-2xl shadow-2xl w-full max-w-sm overflow-hidden animate-fade-in-up">
            <div className="px-6 py-4 border-b border-white/10 flex justify-between items-center">
              <h3 className="font-semibold text-white">레슨 휴무 및 일정 등록</h3>
              <button onClick={cancelEvent} className="text-gray-400 hover:text-white transition-colors">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-6">
              <label className="block text-xs font-bold text-gray-400 uppercase tracking-wider mb-2">일정 종류</label>
              
              {/* Quick Preset Buttons */}
              <div className="flex flex-wrap gap-1.5 mb-3">
                <button
                  type="button"
                  onClick={() => {
                    setEventType('08:00~17:30 레슨 휴무');
                    setEventStartTime('08:00');
                    setEventEndTime('17:30');
                    setIsAllDay(false);
                  }}
                  className={clsx(
                    "px-2.5 py-1.5 rounded-lg text-xs font-bold border transition-all flex items-center gap-1",
                    eventType === '08:00~17:30 레슨 휴무'
                      ? "bg-rose-500/20 text-rose-300 border-rose-500 font-extrabold shadow-sm"
                      : "bg-white/5 text-gray-300 border-white/10 hover:bg-white/10"
                  )}
                >
                  <Clock className="w-3.5 h-3.5 text-rose-400" />
                  <span>08:00 ~ 17:30 레슨 휴무</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setEventType('연차');
                    setIsAllDay(true);
                  }}
                  className={clsx(
                    "px-2.5 py-1.5 rounded-lg text-xs font-bold border transition-all",
                    isAllDay && eventType === '연차'
                      ? "bg-rose-500/20 text-rose-300 border-rose-500 font-extrabold"
                      : "bg-white/5 text-gray-300 border-white/10 hover:bg-white/10"
                  )}
                >
                  <span>종일 연차</span>
                </button>
              </div>

              <select 
                value={eventType}
                onChange={e => {
                  const val = e.target.value;
                  setEventType(val);
                  if (val === '08:00~17:30 레슨 휴무') {
                    setEventStartTime('08:00');
                    setEventEndTime('17:30');
                    setIsAllDay(false);
                  } else if (val === '연차') {
                    setIsAllDay(true);
                  } else {
                    setIsAllDay(false);
                  }
                }}
                className="w-full bg-black/30 border border-white/10 rounded-xl px-4 py-3 text-white focus:outline-none focus:border-emerald-500 transition-colors appearance-none mb-4 text-xs font-bold"
              >
                <option value="08:00~17:30 레슨 휴무" className="bg-apple-dark">08:00 ~ 17:30 레슨 휴무 (평일 주간 휴무)</option>
                <option value="레슨 휴무 (개인 일정)" className="bg-apple-dark">레슨 휴무 (개인 일정 - 예약 마감 처리)</option>
                <option value="대회 / 행사" className="bg-apple-dark">대회 / 외부 행사</option>
                <option value="연차" className="bg-apple-dark">연차 (종일 휴무)</option>
                <option value="기타" className="bg-apple-dark">기타 (일정 메모)</option>
              </select>
              
              {eventType !== '레슨 휴무 (개인 일정)' && eventType !== '08:00~17:30 레슨 휴무' && eventType !== '연차' && (
                <div className="mb-4">
                  <label className="block text-xs text-gray-400 mb-1">상세 제목</label>
                  <input 
                    type="text" 
                    value={eventTitle}
                    onChange={e => setEventTitle(e.target.value)}
                    className="w-full bg-black/30 border border-white/10 rounded-xl px-4 py-3 text-white focus:outline-none focus:border-emerald-500 transition-colors text-xs"
                    placeholder="예: USTGF 프로 대회 참가"
                  />
                </div>
              )}
              
              <div className="mb-4">
                {!isAllDay ? (
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs text-gray-400 mb-1">시작 시간</label>
                      <select 
                        value={eventStartTime}
                        onChange={e => setEventStartTime(e.target.value)}
                        className="w-full bg-black/30 border border-white/10 rounded-xl px-3 py-2 text-white text-xs focus:outline-none focus:border-emerald-500 transition-colors appearance-none font-mono"
                      >
                        {TIME_OPTIONS.map(t => <option key={t} value={t} className="bg-apple-dark">{t}</option>)}
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs text-gray-400 mb-1">종료 시간</label>
                      <select 
                        value={eventEndTime}
                        onChange={e => setEventEndTime(e.target.value)}
                        className="w-full bg-black/30 border border-white/10 rounded-xl px-3 py-2 text-white text-xs focus:outline-none focus:border-emerald-500 transition-colors appearance-none font-mono"
                      >
                        {TIME_OPTIONS.map(t => <option key={t} value={t} className="bg-apple-dark">{t}</option>)}
                      </select>
                    </div>
                  </div>
                ) : (
                  <div className="p-3 bg-white/5 border border-white/10 rounded-xl text-center text-xs text-rose-300 font-bold">
                    종일 연차로 등록됩니다.
                  </div>
                )}
              </div>

              <div className="mt-6 flex gap-3">
                <button onClick={cancelEvent} className="flex-1 py-3 bg-white/5 hover:bg-white/10 text-white rounded-xl transition-colors font-bold text-xs">취소</button>
                <button onClick={submitEvent} className="flex-1 py-3 bg-emerald-500 hover:bg-emerald-400 text-black font-bold rounded-xl transition-colors text-xs shadow-[0_0_15px_rgba(16,185,129,0.3)]">등록</button>
              </div>
            </div>
          </div>
        </div>
      )}

      <QuickBookingModal
        isOpen={isNewBookingModalOpen}
        onClose={() => setIsNewBookingModalOpen(false)}
        defaultCounselorId={selectedCounselorId !== 'all' ? selectedCounselorId : undefined}
      />

      {selectedTicket && (
        <TicketDetailModal ticket={selectedTicket} onClose={() => setSelectedTicket(null)} />
      )}
    </div>
  );
};

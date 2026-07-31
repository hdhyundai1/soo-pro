import { safeFormat } from '../utils/safeDate';
import { safeDate } from '../utils/safeDate';
import React, { useState, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { LessonBooking } from '../types';
import { X, Check, Trash2, Phone, Award, Calendar, User, Trophy, Clock, AlertTriangle } from 'lucide-react';
import { useCounselorStore } from '../store/counselorStore';
import { useFirestore } from '../hooks/useFirestore';
import { useScheduleStore } from '../store/scheduleStore';
import { useAuthStore } from '../store/authStore';
import { format, addMinutes } from 'date-fns';
import { GOLF_INSTRUCTORS } from '../constants';
import { useTicketStore } from '../store/ticketStore';

interface Props {
  ticket: LessonBooking;
  onClose: () => void;
}

const TIME_SLOTS_30MIN = [
  "06:00 ~ 06:30", "06:30 ~ 07:00", "07:00 ~ 07:30", "07:30 ~ 08:00",
  "08:00 ~ 08:30", "08:30 ~ 09:00", "09:00 ~ 09:30", "09:30 ~ 10:00",
  "10:00 ~ 10:30", "10:30 ~ 11:00", "11:00 ~ 11:30", "11:30 ~ 12:00",
  "12:00 ~ 12:30", "12:30 ~ 13:00", "13:00 ~ 13:30", "13:30 ~ 14:00",
  "14:00 ~ 14:30", "14:30 ~ 15:00", "15:00 ~ 15:30", "15:30 ~ 16:00",
  "16:00 ~ 16:30", "16:30 ~ 17:00", "17:00 ~ 17:30", "17:30 ~ 18:00",
  "18:00 ~ 18:30", "18:30 ~ 19:00", "19:00 ~ 19:30", "19:30 ~ 20:00",
  "20:00 ~ 20:30", "20:30 ~ 21:00", "21:00 ~ 21:30", "21:30 ~ 22:00",
  "22:00 ~ 22:30"
];

export const TicketDetailModal: React.FC<Props> = ({ ticket: initialTicket, onClose }) => {
  const allTickets = useTicketStore(state => state.tickets) as unknown as LessonBooking[];
  const ticket = allTickets.find(t => t.id === initialTicket.id) || initialTicket;

  const instructors = useCounselorStore(state => state.counselors);
  const { role } = useAuthStore();
  const { updateTicket, deleteTicket, removeEventFromDB } = useFirestore();
  const { addEvent } = useScheduleStore();
  
  const [selectedInstructor, setSelectedInstructor] = useState(ticket.instructor_id || 'pro_park');
  const [coachingNotes, setCoachingNotes] = useState(ticket.coaching_notes || ticket.action_result || '');
  
  const [lessonDate, setLessonDate] = useState('');
  const [lessonStartTime, setLessonStartTime] = useState('');
  const [lessonEndTime, setLessonEndTime] = useState('');

  useEffect(() => {
    setSelectedInstructor(ticket.instructor_id || 'pro_park');
    setCoachingNotes(ticket.coaching_notes || ticket.action_result || '');
    
    if (ticket.reservation_time) {
      const start = safeDate(ticket.reservation_time);
      if (!isNaN(start.getTime())) {
        setLessonDate(format(start, 'yyyy-MM-dd'));
        const startStr = format(start, 'HH:mm');
        setLessonStartTime(startStr);
        
        if (ticket.reservation_end_time) {
          setLessonEndTime(safeFormat(ticket.reservation_end_time, 'HH:mm'));
        } else {
          const end = addMinutes(start, 30);
          setLessonEndTime(format(end, 'HH:mm'));
        }
      }
    }
  }, [ticket]);

  const currentSlotString = lessonStartTime && lessonEndTime ? `${lessonStartTime} ~ ${lessonEndTime}` : '';

  const handleSlotSelect = (slotValue: string) => {
    if (!slotValue) {
      setLessonStartTime('');
      setLessonEndTime('');
      return;
    }
    const [startStr, endStr] = slotValue.split(' ~ ');
    setLessonStartTime(startStr);
    setLessonEndTime(endStr);
  };

  // Confirm Reservation
  const handleConfirmReservation = async () => {
    const updates: Partial<LessonBooking> = {
      status: '예약확정', 
      instructor_id: selectedInstructor 
    };
    
    if (lessonDate && lessonStartTime) {
      updates.reservation_time = `${lessonDate}T${lessonStartTime}:00`;
      if (lessonEndTime) {
        updates.reservation_end_time = `${lessonDate}T${lessonEndTime}:00`;
      } else {
        const start = new Date(`${lessonDate}T${lessonStartTime}:00`);
        const end = addMinutes(start, 30);
        updates.reservation_end_time = end.toISOString();
      }
    }
    
    await updateTicket(ticket.id!, updates as any);
    
    let start = new Date();
    if (updates.reservation_time) {
      const parsed = safeDate(updates.reservation_time);
      if (!isNaN(parsed.getTime())) {
        start = parsed;
      }
    }
    let end = addMinutes(start, 30);
    if (updates.reservation_end_time) {
      const parsedEnd = safeDate(updates.reservation_end_time);
      if (!isNaN(parsedEnd.getTime())) {
        end = parsedEnd;
      }
    }
    
    addEvent({
      id: ticket.id!,
      counselorId: selectedInstructor,
      title: `[확정] ${ticket.member_name} (${ticket.category})`,
      start: start.toISOString(),
      end: end.toISOString(),
      type: '레슨'
    });
    
    onClose();
  };

  const [isCompleting, setIsCompleting] = useState(false);
  const handleComplete = async () => {
    setIsCompleting(true);
    let finalResTime = ticket.reservation_time;
    let finalResEndTime = ticket.reservation_end_time;

    if (lessonDate && lessonStartTime && lessonEndTime) {
      const newStart = new Date(`${lessonDate}T${lessonStartTime}:00`);
      const newEnd = new Date(`${lessonDate}T${lessonEndTime}:00`);
      
      if (!isNaN(newStart.getTime()) && !isNaN(newEnd.getTime())) {
        finalResTime = newStart.toISOString();
        finalResEndTime = newEnd.toISOString();
      }
    }

    const updates = { 
      status: '레슨완료' as const,
      coaching_notes: coachingNotes,
      action_result: coachingNotes,
      reservation_time: finalResTime,
      reservation_end_time: finalResEndTime,
      instructor_id: selectedInstructor
    };

    useTicketStore.getState().updateTicketStatus(ticket.id!, '레슨완료');
    await updateTicket(ticket.id!, updates as any);

    // Update schedule event as well
    if (ticket.id && finalResTime) {
      addEvent({
        id: ticket.id,
        counselorId: selectedInstructor,
        title: `[완료] ${ticket.member_name} (${ticket.category})`,
        start: finalResTime,
        end: finalResEndTime || finalResTime,
        type: '레슨'
      });
    }
    
    setIsCompleting(false);
    onClose();
  };

  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [showNoShowConfirm, setShowNoShowConfirm] = useState(false);

  const executeNoShow = async () => {
    if (ticket.id) {
      try {
        useTicketStore.getState().updateTicketStatus(ticket.id, '노쇼');
        await updateTicket(ticket.id, { status: '노쇼' });
      } catch (err) {
        console.error(err);
        alert('노쇼 처리 중 오류가 발생했습니다.');
      }
    }
    onClose();
  };

  const executeDelete = async () => {
    if (ticket.id) {
      try {
        useTicketStore.getState().removeTicket(ticket.id);
        useScheduleStore.getState().removeEvent(ticket.id);
        await deleteTicket(ticket.id);
      } catch (err) {
        console.error(err);
        alert('삭제 처리 중 오류가 발생했습니다.');
      }
    }
    onClose();
  };

  return createPortal(
    <div className="fixed top-0 left-0 w-full h-[100dvh] bg-black/70 backdrop-blur-md flex items-center justify-center z-[100] p-4 animate-fade-in-up">
      <div className="glass-panel w-full max-w-2xl overflow-hidden flex flex-col max-h-full border border-emerald-500/20 shadow-2xl rounded-3xl">
        <div className="px-6 py-4 border-b border-white/10 flex justify-between items-center bg-emerald-950/40 backdrop-blur-md">
          <div className="flex items-center gap-2 text-emerald-400">
            <Award className="w-5 h-5" />
            <h2 className="text-base font-bold text-white tracking-wide">레슨 예약 상세 관리</h2>
          </div>
          <div className="flex gap-2 items-center">
            <button 
              onClick={() => setShowDeleteConfirm(true)} 
              className="flex items-center gap-1.5 px-3 py-1.5 hover:bg-red-500/20 rounded-xl text-red-400 transition-colors text-xs font-bold mr-1" 
              title="취소/삭제"
            >
              <Trash2 className="w-4 h-4" />
              예약 취소
            </button>
            <button onClick={onClose} className="p-1.5 hover:bg-white/10 rounded-full text-gray-400 hover:text-white transition-colors">
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>
        
        <div className="p-6 pb-8 overflow-y-auto flex-1 custom-scrollbar space-y-6">
          <div className="grid grid-cols-2 gap-4 bg-gray-900/90 p-4 rounded-2xl border border-gray-600">
            <div>
              <p className="text-xs text-gray-200 font-extrabold tracking-wider uppercase mb-1">회원 성함</p>
              <p className="text-white font-extrabold text-lg flex items-center gap-2">
                <User className="w-5 h-5 text-emerald-400" /> {ticket.member_name}
              </p>
            </div>
            <div>
              <p className="text-xs text-gray-200 font-extrabold tracking-wider uppercase mb-1">연락처</p>
              {ticket.phone_number ? (
                <a href={`tel:${ticket.phone_number}`} className="text-emerald-300 hover:underline font-extrabold text-base flex items-center gap-1 font-mono">
                  <Phone className="w-4 h-4 text-emerald-400" /> {ticket.phone_number}
                </a>
              ) : (
                <p className="text-gray-300 font-bold text-base">-</p>
              )}
            </div>
            <div>
              <p className="text-xs text-gray-200 font-extrabold tracking-wider uppercase mb-1">구력 및 평균 타수</p>
              <p className="text-white font-bold text-sm sm:text-base">{ticket.handicap || '정보 없음'}</p>
            </div>
            <div>
              <p className="text-xs text-gray-200 font-extrabold tracking-wider uppercase mb-1">레슨 과목</p>
              <p className="text-emerald-300 font-extrabold text-base">{ticket.category}</p>
            </div>
            <div>
              <p className="text-xs text-gray-200 font-extrabold tracking-wider uppercase mb-1">현재 상태</p>
              <span className={`inline-block px-3.5 py-1 rounded-full text-xs sm:text-sm font-extrabold border shadow-sm ${
                ticket.status === '예약대기' ? 'bg-amber-950 text-amber-200 border-amber-400' :
                ticket.status === '예약확정' ? 'bg-emerald-950 text-emerald-200 border-emerald-400' :
                ticket.status === '레슨완료' ? 'bg-sky-950 text-sky-200 border-sky-400' :
                ticket.status === '노쇼' ? 'bg-purple-950 text-purple-200 border-purple-400' :
                'bg-rose-950 text-rose-200 border-rose-400'
              }`}>
                {ticket.status}
              </span>
            </div>
            <div>
              <p className="text-xs text-gray-200 font-extrabold tracking-wider uppercase mb-1">희망 일시</p>
              <p className="text-emerald-300 font-extrabold text-base font-mono">
                {ticket.reservation_time ? safeFormat(ticket.reservation_time, 'yyyy-MM-dd HH:mm') : '미정'}
              </p>
            </div>
            {ticket.summary && (
              <div className="col-span-2 pt-2 border-t border-gray-700">
                <p className="text-xs text-gray-200 font-extrabold tracking-wider uppercase mb-1">회원 고민/요청사항</p>
                <p className="p-3.5 bg-black/80 border border-gray-600 rounded-xl text-sm font-medium text-white leading-relaxed">
                  {ticket.summary}
                </p>
              </div>
            )}
          </div>

          <div className="border-t border-gray-700 pt-4 space-y-4">
            <h3 className="text-base font-extrabold text-white tracking-wide flex items-center gap-2">
              <Calendar className="w-5 h-5 text-emerald-400" /> 강사 확정 및 레슨 시간 조정
            </h3>
            
            <div className={(instructors.length > 1 ? instructors : GOLF_INSTRUCTORS).length > 1 ? "grid grid-cols-1 md:grid-cols-2 gap-3" : "grid grid-cols-1 md:grid-cols-3 gap-3"}>
              {(instructors.length > 1 ? instructors : GOLF_INSTRUCTORS).length > 1 && (
                <div>
                  <label className="block text-xs font-extrabold text-gray-200 mb-1">담당 강사/프로 지정</label>
                  <select 
                    value={selectedInstructor}
                    onChange={(e) => setSelectedInstructor(e.target.value)}
                    className="w-full bg-black/80 border border-gray-500 rounded-xl px-3.5 py-2.5 text-sm font-bold text-white focus:outline-none focus:border-emerald-400"
                  >
                    {(instructors.length > 0 ? instructors : GOLF_INSTRUCTORS).map(i => (
                      <option key={i.id} value={i.id}>
                        {i.name.includes('프로') ? i.name : `${i.name} 프로`} ({i.title})
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div>
                <label className="block text-xs font-extrabold text-gray-200 mb-1">확정 레슨 날짜</label>
                <input 
                  type="date" 
                  value={lessonDate}
                  onChange={(e) => setLessonDate(e.target.value)}
                  className="w-full bg-black/80 border border-gray-500 rounded-xl px-3.5 py-2.5 text-sm font-bold text-white focus:outline-none focus:border-emerald-400 cursor-pointer"
                />
              </div>

              <div className="col-span-1 md:col-span-2">
                <label className="block text-xs font-extrabold text-gray-200 mb-1 flex items-center gap-1">
                  <Clock className="w-4 h-4 text-emerald-400" /> 30분 레슨 시간 선택 (단일 지정)
                </label>
                <select 
                  value={currentSlotString}
                  onChange={(e) => handleSlotSelect(e.target.value)}
                  className="w-full bg-black/80 border border-gray-500 rounded-xl px-3.5 py-2.5 text-sm font-mono text-emerald-300 focus:outline-none focus:border-emerald-400 font-extrabold"
                >
                  <option value="">레슨 타임 선택 (30분 단위)</option>
                  {TIME_SLOTS_30MIN.map(slot => (
                    <option key={slot} value={slot}>{slot}</option>
                  ))}
                  {currentSlotString && !TIME_SLOTS_30MIN.includes(currentSlotString) && (
                    <option value={currentSlotString}>{currentSlotString}</option>
                  )}
                </select>
              </div>
            </div>

            {ticket.status === '예약대기' && (
              <button 
                onClick={handleConfirmReservation}
                className="w-full py-3.5 bg-emerald-500 text-black font-extrabold text-sm md:text-base rounded-xl hover:bg-emerald-400 transition-all shadow-[0_0_15px_rgba(16,185,129,0.3)]"
              >
                레슨 예약 확정 승인하기
              </button>
            )}
          </div>

          <div className="border-t border-gray-700 pt-4 space-y-3">
            <h3 className="text-base font-extrabold text-white tracking-wide flex items-center gap-2">
              <Trophy className="w-5 h-5 text-emerald-400" /> 프로 코칭 메모 & 피드백
            </h3>
            
            <textarea 
              rows={4}
              value={coachingNotes}
              onChange={(e) => setCoachingNotes(e.target.value)}
              className="w-full bg-black/80 border border-gray-500 rounded-2xl p-4 text-sm font-medium text-white focus:outline-none focus:border-emerald-400 resize-none placeholder:text-gray-400"
              placeholder="회원 교정 포인트, 훈련 과제, 다음 레슨 안내 등을 작성하세요."
            />

            <div className="flex flex-wrap justify-end gap-2.5 pt-2">
              {ticket.status !== '노쇼' && ticket.status !== '레슨완료' && (
                <button
                  onClick={() => setShowNoShowConfirm(true)}
                  className="px-4 py-3 bg-purple-950 hover:bg-purple-900 text-purple-200 border border-purple-400 font-extrabold text-xs md:text-sm rounded-xl transition-all flex items-center gap-1.5 shadow"
                >
                  <AlertTriangle className="w-4 h-4 text-purple-300" /> 노쇼 처리
                </button>
              )}
              <button 
                onClick={handleComplete}
                className="px-5 py-3 bg-sky-600 hover:bg-sky-500 text-white font-extrabold text-xs md:text-sm rounded-xl transition-all flex items-center gap-1.5 shadow"
              >
                <Check className="w-4 h-4" /> 레슨 완료 처리 및 코칭 저장
              </button>
            </div>
          </div>
        </div>
      </div>

      {showNoShowConfirm && (
        <div className="fixed top-0 left-0 w-full h-[100dvh] bg-black/80 backdrop-blur-sm flex items-center justify-center z-[110] p-4">
          <div className="glass-panel w-full max-w-sm p-6 flex flex-col items-center text-center border border-purple-500/30 rounded-3xl">
            <div className="w-10 h-10 rounded-full bg-purple-500/20 flex items-center justify-center mb-3 text-purple-400">
              <AlertTriangle className="w-5 h-5" />
            </div>
            <h3 className="text-lg font-bold text-white mb-2">노쇼 처리 확인</h3>
            <p className="text-xs text-gray-400 mb-6">해당 예약을 '노쇼' 상태로 처리하시겠습니까?</p>
            <div className="flex gap-3 w-full">
              <button 
                type="button"
                onClick={() => setShowNoShowConfirm(false)}
                className="flex-1 px-4 py-2.5 bg-white/5 border border-white/10 text-white text-xs font-bold rounded-xl"
              >
                취소
              </button>
              <button 
                type="button"
                onClick={executeNoShow}
                className="flex-1 px-4 py-2.5 bg-purple-600 hover:bg-purple-500 text-white text-xs font-bold rounded-xl shadow-[0_0_15px_rgba(147,51,234,0.3)]"
              >
                노쇼 처리하기
              </button>
            </div>
          </div>
        </div>
      )}

      {showDeleteConfirm && (
        <div className="fixed top-0 left-0 w-full h-[100dvh] bg-black/80 backdrop-blur-sm flex items-center justify-center z-[110] p-4">
          <div className="glass-panel w-full max-w-sm p-6 flex flex-col items-center text-center border border-red-500/30 rounded-3xl">
            <h3 className="text-lg font-bold text-white mb-2">예약 취소 확인</h3>
            <p className="text-xs text-gray-400 mb-6">해당 예약을 정말로 취소/삭제하시겠습니까?</p>
            <div className="flex gap-3 w-full">
              <button 
                onClick={() => setShowDeleteConfirm(false)}
                className="flex-1 px-4 py-2.5 bg-white/5 border border-white/10 text-white text-xs font-bold rounded-xl"
              >
                돌아가기
              </button>
              <button 
                onClick={executeDelete}
                className="flex-1 px-4 py-2.5 bg-red-500 text-white text-xs font-bold rounded-xl shadow-[0_0_15px_rgba(239,68,68,0.3)]"
              >
                삭제하기
              </button>
            </div>
          </div>
        </div>
      )}
    </div>,
    document.body
  );
};

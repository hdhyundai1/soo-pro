import { useEffect } from 'react';
import { collection, onSnapshot, query, addDoc, updateDoc, doc, getDocs, where, deleteDoc, setDoc } from 'firebase/firestore';
import { db } from '../lib/firebase';
import { useTicketStore } from '../store/ticketStore';
import { useCounselorStore, CounselorUser } from '../store/counselorStore';
import { useMemberStore, Member } from '../store/memberStore';
import { LessonBooking } from '../types';
import { useAuthStore } from '../store/authStore';
import { useScheduleStore } from '../store/scheduleStore';
import { GOLF_INSTRUCTORS } from '../constants';

export const useFirestore = () => {
  const setTickets = useTicketStore((state) => state.setTickets);
  const setCounselors = useCounselorStore((state) => state.setCounselors);
  const setMembers = useMemberStore((state) => state.setMembers);
  const { role, user } = useAuthStore();

  useEffect(() => {
    // Sync Instructors (Golf Instructors)
    const cQuery = query(collection(db, 'golf_lesson_instructors'));
    const unsubCounselors = onSnapshot(cQuery, async (snapshot) => {
      try {
        if (snapshot.empty) {
          // Seed instructors if empty
          const promises = GOLF_INSTRUCTORS.map(c => 
            setDoc(doc(db, 'golf_lesson_instructors', c.id), {
              ...c,
              password: '1234'
            })
          );
          await Promise.all(promises);
        } else {
          const cList: CounselorUser[] = [];
          snapshot.forEach((docSnap) => {
            const data = docSnap.data();
            let title = data.title;
            if (title && (title.includes('KPGA') || title.includes('KLPGA'))) {
              title = title.replace(/KLPGA/g, 'USTGF').replace(/KPGA/g, 'USTGF');
              updateDoc(docSnap.ref, { title });
              data.title = title;
            }
            cList.push({ id: docSnap.id, ...data } as CounselorUser);
          });
          const parkOnly = cList.filter(c => c.id === 'pro_park' || c.name.includes('박상수'));
          setCounselors(parkOnly.length > 0 ? parkOnly : (GOLF_INSTRUCTORS as CounselorUser[]));
        }
      } catch (e) {
        console.error('Error handling instructor snapshot:', e);
      }
    }, (err) => {
      console.warn('Firestore instructor sync error, fallback to defaults:', err);
      setCounselors(GOLF_INSTRUCTORS as CounselorUser[]);
    });

    // Sync Members
    const membersQuery = query(collection(db, 'golf_lesson_members'));
    const unsubMembers = onSnapshot(membersQuery, (snapshot) => {
      const mList: Member[] = [];
      snapshot.forEach((doc) => {
        mList.push({ id: doc.id, ...doc.data() } as Member);
      });
      setMembers(mList);
    }, (err) => {
      console.warn('Firestore members sync error:', err);
    });

    if (!user) {
      return () => {
        unsubCounselors();
        unsubMembers();
      };
    }

    // Sync Schedules / Events
    const eventsQuery = query(collection(db, 'golf_lesson_schedules'));
    const unsubEvents = onSnapshot(eventsQuery, (snapshot) => {
      const eventsList: any[] = [];
      snapshot.forEach((doc) => {
        eventsList.push({ id: doc.id, ...doc.data() });
      });
      useScheduleStore.getState().setEvents(eventsList);
    }, (err) => {
      console.warn('Firestore events sync error:', err);
    });

    let q = query(collection(db, 'golf_lesson_bookings'));
    
    const unsubTickets = onSnapshot(q, (snapshot) => {
      const tickets: LessonBooking[] = [];
      snapshot.forEach((doc) => {
        tickets.push({ id: doc.id, ...doc.data() } as LessonBooking);
      });
      setTickets(tickets);
    }, (err) => {
      console.warn('Firestore tickets sync error:', err);
    });

    return () => {
      unsubCounselors();
      unsubMembers();
      unsubTickets();
      unsubEvents();
    };
  }, [setTickets, setCounselors, setMembers, role, user]);

  const addTicket = async (ticket: Omit<LessonBooking, 'id'>) => {
    await addDoc(collection(db, 'golf_lesson_bookings'), {
      ...ticket,
      created_at: Date.now()
    });
  };

  const updateTicketStatus = async (id: string, status: LessonBooking['status']) => {
    await updateDoc(doc(db, 'golf_lesson_bookings', id), { status });
  };

  const updateTicket = async (id: string, updates: Partial<LessonBooking>) => {
    await updateDoc(doc(db, 'golf_lesson_bookings', id), updates);
  };

  const checkNoShowPenalty = async (memberId: string) => {
    const q = query(collection(db, 'golf_lesson_bookings'), where('member_id', '==', memberId), where('status', '==', '노쇼'));
    const snapshot = await getDocs(q);
    return snapshot.size >= 3;
  };

  const deleteTicket = async (id: string) => {
    await deleteDoc(doc(db, 'golf_lesson_bookings', id));
  };

  const addEventToDB = async (event: any) => {
    const docRef = event.id ? doc(db, 'golf_lesson_schedules', event.id) : doc(collection(db, 'golf_lesson_schedules'));
    await setDoc(docRef, { ...event, id: docRef.id });
  };

  const removeEventFromDB = async (id: string) => {
    await deleteDoc(doc(db, 'golf_lesson_schedules', id));
  };

  const updateEventInDB = async (id: string, updates: any) => {
    await updateDoc(doc(db, 'golf_lesson_schedules', id), updates);
  };

  const updateCounselorPassword = async (id: string, newPassword: string) => {
    await setDoc(doc(db, 'golf_lesson_instructors', id), { password: newPassword }, { merge: true });
  };

  const addCounselorToDB = async (counselor: any) => {
    await setDoc(doc(db, 'golf_lesson_instructors', counselor.id), counselor);
  };

  const updateCounselorInDB = async (id: string, updates: any) => {
    await updateDoc(doc(db, 'golf_lesson_instructors', id), updates);
  };

  const removeCounselorFromDB = async (id: string) => {
    await updateDoc(doc(db, 'golf_lesson_instructors', id), { isRetired: true });
  };

  const reinstateCounselorInDB = async (id: string) => {
    await updateDoc(doc(db, 'golf_lesson_instructors', id), { isRetired: false });
  };

  const permanentlyDeleteCounselorFromDB = async (id: string) => {
    await deleteDoc(doc(db, 'golf_lesson_instructors', id));
  };

  const addOrUpdateMember = async (member: { id?: string; name: string; phone_number: string; total_allowed_lessons: number; hand?: '우타' | '좌타'; skill_level?: '입문' | '초급' | '중급' | '상급'; target_goal?: string; notes?: string }) => {
    const docId = member.id || `${member.name.trim()}_${member.phone_number.replace(/[^0-9]/g, '')}`;
    const docRef = doc(db, 'golf_lesson_members', docId);
    await setDoc(docRef, {
      id: docId,
      name: member.name,
      phone_number: member.phone_number,
      total_allowed_lessons: member.total_allowed_lessons,
      hand: member.hand || '우타',
      skill_level: member.skill_level || '초급',
      target_goal: member.target_goal || '',
      notes: member.notes || '',
      created_at: Date.now()
    }, { merge: true });
  };

  const updateMemberAllowedLessons = async (id: string, total_allowed_lessons: number) => {
    await setDoc(doc(db, 'golf_lesson_members', id), { total_allowed_lessons }, { merge: true });
  };

  const deleteMemberFromDB = async (id: string, memberName?: string, phoneNumber?: string) => {
    try {
      if (id) {
        await deleteDoc(doc(db, 'golf_lesson_members', id));
      }
    } catch (e) {
      console.warn('Error deleting member by ID:', e);
    }

    if (memberName) {
      try {
        const q = query(collection(db, 'golf_lesson_members'), where('name', '==', memberName));
        const snap = await getDocs(q);
        snap.forEach((d) => deleteDoc(d.ref));
      } catch (e) {
        console.warn('Error deleting member by name:', e);
      }
    }

    // Delete associated tickets from 'golf_lesson_bookings'
    try {
      if (memberName) {
        const qTickets = query(collection(db, 'golf_lesson_bookings'), where('member_name', '==', memberName));
        const snapTickets = await getDocs(qTickets);
        snapTickets.forEach((d) => deleteDoc(d.ref));
      }
      if (id) {
        const qTickets2 = query(collection(db, 'golf_lesson_bookings'), where('member_id', '==', id));
        const snapTickets2 = await getDocs(qTickets2);
        snapTickets2.forEach((d) => deleteDoc(d.ref));
      }
    } catch (e) {
      console.warn('Error deleting tickets for member:', e);
    }

    // Delete associated schedules from 'golf_lesson_schedules'
    try {
      if (memberName) {
        const qSched = query(collection(db, 'golf_lesson_schedules'), where('member_name', '==', memberName));
        const snapSched = await getDocs(qSched);
        snapSched.forEach((d) => deleteDoc(d.ref));
      }
    } catch (e) {
      console.warn('Error deleting schedules for member:', e);
    }
  };

  return { 
    addTicket, 
    updateTicketStatus, 
    updateTicket, 
    checkNoShowPenalty, 
    deleteTicket, 
    addEventToDB, 
    removeEventFromDB, 
    updateEventInDB,
    updateCounselorPassword, 
    addCounselorToDB, 
    updateCounselorInDB, 
    removeCounselorFromDB,
    reinstateCounselorInDB,
    permanentlyDeleteCounselorFromDB,
    addOrUpdateMember,
    updateMemberAllowedLessons,
    deleteMemberFromDB
  };
};


import React, { useState } from 'react';
import { useAuthStore } from '../store/authStore';
import { useCounselorStore } from '../store/counselorStore';
import { useFirestore } from '../hooks/useFirestore';
import { Lock, Award } from 'lucide-react';
import { collection, query, where, getDocs } from 'firebase/firestore';
import { db } from '../lib/firebase';
import { PROGRAM_NAME } from '../constants';

export const Login = () => {
  const login = useAuthStore(state => state.login);
  const counselors = useCounselorStore(state => state.counselors);
  const { updateCounselorPassword } = useFirestore();
  
  const [role, setRole] = useState<'worker' | 'counselor' | 'admin'>('worker');
  const [name, setName] = useState('');
  const [phoneNumber, setPhoneNumber] = useState('');
  const [counselorInputId, setCounselorInputId] = useState('');
  const [password, setPassword] = useState('');
  const [isLoading, setIsLoading] = useState(false);

  // Password change state
  const [isChangingPassword, setIsChangingPassword] = useState(false);
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    
    if (role === 'worker') {
      if (!name.trim()) return alert('회원 성함을 입력하세요.');
      if (!phoneNumber || phoneNumber.length < 9) return alert('연락처(핸드폰 번호)를 입력하세요.');
      if (!password || password.length !== 4) return alert('예약 조회용 비밀번호 4자리를 입력하세요.');
      
      const cleanPhone = phoneNumber.replace(/[^0-9]/g, '');
      const memberUid = cleanPhone || name.trim();

      login({ uid: memberUid, name: name.trim(), phone_number: phoneNumber, password: password }, 'worker');
      return;
    }

    if (role === 'counselor' || role === 'admin') {
      if (!counselorInputId || !password) return alert('프로 ID와 비밀번호를 입력하세요.');

      const input = counselorInputId.trim().toLowerCase();

      // Check default admin
      if (input === 'admin' || input === 'pro') {
        if (password !== 'admin' && password !== '1234') {
          return alert('비밀번호가 틀렸습니다. (기본: 1234 또는 admin)');
        }
        login({ uid: 'pro_park', name: '박상수 프로' }, role === 'admin' ? 'admin' : 'counselor');
        return;
      }

      const matchInstructor = counselors.find(c => (c.id || '').toLowerCase() === input || (c.name || '').includes(counselorInputId));

      if (!matchInstructor) {
        // Fallback for default 박상수 프로 login
        if (input === 'pro_park' || input === 'park' || input.includes('박상수')) {
          if (password !== '1234') {
            return alert('비밀번호가 틀렸습니다. (기본: 1234)');
          }
          login({ uid: 'pro_park', name: '박상수 프로' }, role === 'admin' ? 'admin' : 'counselor');
          return;
        }
        return alert('등록되지 않은 프로/관리자 계정입니다.');
      }

      const targetPassword = (matchInstructor as any).password || '1234';
      if (password !== targetPassword) {
        return alert('비밀번호가 일치하지 않습니다.');
      }

      if (isChangingPassword) {
        if (!newPassword || newPassword !== confirmPassword) {
          return alert('새 비밀번호가 일치하지 않습니다.');
        }
        await updateCounselorPassword(matchInstructor.id, newPassword);
        alert('비밀번호가 변경되었습니다. 새 비밀번호로 로그인해주세요.');
        setIsChangingPassword(false);
        setPassword('');
        setNewPassword('');
        setConfirmPassword('');
        return;
      }

      login({ uid: matchInstructor.id, name: matchInstructor.name }, role === 'admin' ? 'admin' : 'counselor');
    }
  };

  return (
    <div className="min-h-full py-8 flex items-center justify-center bg-transparent p-4 relative z-10">
      <div className="glass-panel p-8 md:p-10 w-full max-w-md animate-fade-in-up">
        <div className="text-center mb-8">
          <div className="w-16 h-16 rounded-2xl bg-emerald-500/10 border border-emerald-500/20 flex items-center justify-center mx-auto mb-4 text-emerald-400 shadow-[0_0_20px_rgba(16,185,129,0.15)]">
            <Award className="w-8 h-8" />
          </div>
          <h2 className="text-xl md:text-2xl font-bold text-white tracking-tight">{PROGRAM_NAME}</h2>
          <p className="text-xs text-gray-400 mt-2">USTGF 박상수 프로 1:1 골프 레슨 예약 & 스케줄 시스템</p>
        </div>
        
        <div className="flex bg-apple-gray/50 p-1 rounded-2xl mb-6 border border-apple-border">
          <button
            type="button"
            onClick={() => { setRole('worker'); setPassword(''); }}
            className={`flex-1 py-2.5 text-xs font-semibold rounded-xl transition-all duration-300 ${
              role === 'worker' ? 'bg-white text-black shadow-lg font-bold' : 'text-gray-400 hover:text-white'
            }`}
          >
            레슨 회원 예약
          </button>
          <button
            type="button"
            onClick={() => { setRole('counselor'); setCounselorInputId('pro_park'); setPassword(''); }}
            className={`flex-1 py-2.5 text-xs font-semibold rounded-xl transition-all duration-300 ${
              role === 'counselor' || role === 'admin' ? 'bg-white text-black shadow-lg font-bold' : 'text-gray-400 hover:text-white'
            }`}
          >
            골프 프로 / 관리자
          </button>
        </div>

        <form onSubmit={handleLogin} className="space-y-4">
          {role === 'worker' ? (
            <div className="space-y-4 animate-fade-in-up">
              <div>
                <label className="block text-xs font-semibold text-gray-400 uppercase tracking-wider mb-2">회원 성함</label>
                <input
                  type="text"
                  value={name}
                  onChange={e => setName(e.target.value)}
                  className="w-full px-4 py-3 bg-apple-gray/50 border border-apple-border rounded-xl focus:ring-2 focus:ring-emerald-500/50 outline-none text-white transition-all"
                  placeholder="예: 홍길동"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-gray-400 uppercase tracking-wider mb-2">연락처 (핸드폰 번호)</label>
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
                  className="w-full px-4 py-3 bg-apple-gray/50 border border-apple-border rounded-xl focus:ring-2 focus:ring-emerald-500/50 outline-none text-white transition-all"
                  placeholder="010-0000-0000"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-gray-400 uppercase tracking-wider mb-2">예약 조회 비밀번호 (숫자 4자리)</label>
                <input
                  type="password"
                  inputMode="numeric"
                  pattern="[0-9]*"
                  maxLength={4}
                  value={password}
                  onChange={e => setPassword(e.target.value.replace(/[^0-9]/g, ''))}
                  className="w-full px-4 py-3 bg-apple-gray/50 border border-apple-border rounded-xl focus:ring-2 focus:ring-emerald-500/50 outline-none text-white transition-all"
                  placeholder="비밀번호 4자리 설정 (예: 1234)"
                />
              </div>
            </div>
          ) : (
            <div className="space-y-4 animate-fade-in-up">
              <div>
                <label className="block text-xs font-semibold text-gray-400 uppercase tracking-wider mb-2">강사/프로 ID</label>
                <input
                  type="text"
                  value={counselorInputId}
                  onChange={e => setCounselorInputId(e.target.value)}
                  className="w-full px-4 py-3 bg-apple-gray/50 border border-apple-border rounded-xl focus:ring-2 focus:ring-emerald-500/50 outline-none text-white transition-all"
                  placeholder="예: pro_park 또는 admin"
                />
                <p className="text-[11px] text-gray-500 mt-1">※ 기본 프로 ID: <span className="text-gray-300 font-mono">pro_park</span></p>
              </div>

              <div>
                <label className="block text-xs font-semibold text-gray-400 uppercase tracking-wider mb-2">비밀번호</label>
                <input
                  type="password"
                  value={password}
                  onChange={e => setPassword(e.target.value)}
                  className="w-full px-4 py-3 bg-apple-gray/50 border border-apple-border rounded-xl focus:ring-2 focus:ring-emerald-500/50 outline-none text-white transition-all"
                  placeholder="비밀번호 입력 (기본: 1234)"
                />
              </div>

              {isChangingPassword && (
                <div className="space-y-3 pt-3 border-t border-white/10">
                  <input
                    type="password"
                    value={newPassword}
                    onChange={e => setNewPassword(e.target.value)}
                    className="w-full px-4 py-3 bg-apple-gray/50 border border-apple-border rounded-xl text-white"
                    placeholder="새 비밀번호"
                  />
                  <input
                    type="password"
                    value={confirmPassword}
                    onChange={e => setConfirmPassword(e.target.value)}
                    className="w-full px-4 py-3 bg-apple-gray/50 border border-apple-border rounded-xl text-white"
                    placeholder="새 비밀번호 확인"
                  />
                </div>
              )}

              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={() => setIsChangingPassword(!isChangingPassword)}
                  className="text-xs text-emerald-400 hover:underline flex items-center gap-1"
                >
                  <Lock className="w-3 h-3" /> {isChangingPassword ? '취소' : '비밀번호 변경'}
                </button>
              </div>
            </div>
          )}

          <button
            type="submit"
            disabled={isLoading}
            className="w-full py-4 bg-emerald-500 hover:bg-emerald-400 text-black font-bold rounded-xl transition-all mt-6 shadow-[0_0_20px_rgba(16,185,129,0.3)]"
          >
            {role === 'worker' ? '레슨 예약 바로가기' : '프로 스케줄 관리자 로그인'}
          </button>
        </form>
      </div>
    </div>
  );
};


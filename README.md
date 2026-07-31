# USTGF 박상수 프로 1:1 골프 레슨 예약 시스템 ⛳

USTGF 박상수 프로 1:1 프리미엄 골프 레슨 예약 및 스케줄 관리 웹 애플리케이션입니다.
회원 맞춤형 레슨 예약 접수, 담당 프로 스케줄링, 레슨 진행 현황 관리 및 텔레그램 실시간 알림 기능을 제공합니다.

---

## 🚀 주요 기능

- **회원 모바일 레슨 예약**: 회원 성함 및 연락처 기반 간편 예약 접수 및 내 예약 조회/취소
- **프로/관리자 전용 대시보드**:
  - 레슨 신청 내역 배정, 상태 변경 (예약대기 ➔ 예약확정 ➔ 레슨완료)
  - 주간/월간 스케줄러 (FullCalendar 기반 Drag & Drop 시간 변경)
  - 상담 및 회원 이력 관리 (타수, 좌/우타 정보, 회원별 레슨 통계)
- **텔레그램 실시간 알림 연동**:
  - 신규 레슨 접수시 텔레그램 단체방/담당 프로 자동 메시지 전송
  - 레슨 시작 30분 전 automatic cron reminder 발송

---

## 🛠️ 기술 스택

- **Frontend**: React 19, TypeScript, Tailwind CSS, Lucide Icons, Motion, FullCalendar
- **Backend**: Node.js, Express, Vite Middleware (Dev) / ESBuild CJS Bundle (Prod)
- **Database**: Firebase Firestore
- **Scheduler**: node-cron

---

## 📦 깃허브 배포 및 웹서비스 실행 가이드

### 1. 로컬 개발 환경 실행

```bash
# 1. 의존성 패키지 설치
npm install

# 2. 개발 서버 실행 (포트 3000)
npm run dev
```

브라우저에서 `http://localhost:3000` 접속

---

### 2. Vercel 배포 방법 (추천)

1. 이 프로젝트를 **GitHub** 레포지토리에 푸시합니다.
2. [Vercel](https://vercel.com)에 로그인 후 **Import Project**로 해당 레포지토리를 선택합니다.
3. Framework Preset: **Other** 또는 **Vite** 선택 (프로젝트 내 `vercel.json`에 의해 자동 감지)
4. **Deploy** 버튼 클릭!

---

### 3. Render / Railway / Cloud Run 배포 (Docker 컨테이너)

프로젝트에 포함된 `Dockerfile`을 이용해 단 1분 만에 웹서비스로 배포할 수 있습니다.

```bash
# Docker 이미지 빌드
docker build -t golf-booking-app .

# Docker 컨테이너 실행
docker run -p 3000:3000 golf-booking-app
```

Render, Railway, GCP Cloud Run 서비스에 깃허브 레포지토리를 연결하면 Dockerfile 기반으로 자동 빌드 및 배포됩니다.

---

## ⚙️ 환경 변수 설정 (Optional)

`.env.example` 파일을 참고하여 필요한 경우 환경 변수를 지정할 수 있습니다.

```env
PORT=3000
TELEGRAM_BOT_TOKEN=your_telegram_bot_token
```

> **참고**: 텔레그램 봇 토큰 및 그룹 Chat ID는 설정 메뉴(Settings UI)에서도 직접 등록할 수 있습니다.

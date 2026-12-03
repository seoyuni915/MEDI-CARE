# MEDI:CARE

> **건강·식단 기록 → 복약 관리 → 실비보험 간편 청구 → AI 맞춤 보험 진단**을 하나의 앱으로 연결한 **시니어·만성질환자 맞춤형 올인원 헬스케어 플랫폼**입니다.

---

## 프로젝트 소개

**MEDI:CARE**는 시니어와 만성질환자가 일상 속에서 겪는 복약 누락, 파편화된 건강 기록, 복잡한 실비보험 청구, 불투명한 보험 보장 점검 문제를 하나의 모바일·웹 앱으로 해결하기 위해 기획·개발되었습니다.

- **큰 글씨·고대비 시니어 친화 UI**와 직관적인 5대 탭 구성 (`홈` · `건강` · `복약` · `실비` · `보험`)
- **카메라 기반 AI 자동화**: 식단 사진 칼로리 분석, 인바디·처방전·영수증·보험증권·검진표 OCR, 민감정보 자동 마스킹, AR 알약 복약 인증
- **식약처 공공데이터 공식 연동**: 일반의약품(`e약은요`)과 전문의약품(`의약품 제품 허가정보`)의 효능·용법·부작용·낱알 이미지 제공
- **데일리 포인트 리워드**: 건강 기록, 복약 인증, 실비 청구 시 포인트를 적립하고 리워드 스토어에서 쿠폰으로 교환

---

## 핵심 기능

| 영역 | 주요 기능 |
|---|---|
| **홈 · 마이페이지 · 응급수첩 · 리워드** | JWT 기반 회원가입·로그인, 오늘의 건강·복약·포인트 요약 대시보드, 비상 응급수첩(혈액형·알러지·기저질환·보호자 연락처), 포인트 적립 내역 및 쿠폰 교환 스토어 |
| **건강 탭** | 오늘의 식단·칼로리 기록(음식 사진 AI 칼로리 분석), 맞춤형 건강 위젯(혈당·혈압·수분·컨디션·체중/BMI·걸음수), Mifflin-St Jeor 기반 권장 칼로리 계산, 인바디 촬영 OCR 및 AI 메타인지 건강 리포트 |
| **복약 탭** | 월간 복약 캘린더 & 순응도 링, 처방전/약봉투 OCR·QR·식약처 실시간 검색 등록, 복용 기간 기반 알림 예약, AR 카메라 알약 복약 인증(+20P), 일반·전문의약품 효능/부작용/낱알 이미지 조회, 부작용 메모 |
| **실비 탭** | 영수증·진료비 세부내역서 촬영 및 업로드, Gemini OCR 자동 입력, 주민등록번호 등 민감정보 자동·수동 마스킹, 청구 진행 현황 조회, 보완 요청(`SUP`) 서류 수정·재제출 및 취소 |
| **보험 탭** | 보유 보험 관리(증권 OCR 자동 입력), 건강검진 등록(검진표 OCR), 보유 보험·복약·검진 기반 AI 보장 진단(과잉·중복 / 공백 / 적정), 전화영업(TM) 100% 차단 맞춤 상품 비교 |

---

## AI · 외부 API 연동

| 연동 API | 적용 기능 |
|---|---|
| **Google Gemini API** | 식단 사진 칼로리 분석, 인바디 결과지 OCR, 처방전/약봉투 OCR, AR 알약 복약 판별, 실비 영수증 OCR & 민감정보 좌표 탐지, 보험증권·건강검진표 OCR, AI 건강 리포트 & AI 보장 진단 |
| **식약처 의약품개요정보 (`e약은요`)** | 일반의약품 실시간 검색, 효능·복용법·주의사항·상호작용·부작용 및 낱알 이미지 조회 |
| **식약처 의약품 제품 허가정보 (`Service08`)** | 전문의약품 포함 전체 허가 의약품 상세 정보(효능·용법·주의사항 XML 파싱) 및 낱알 이미지 병렬 조회 |

---

## 기술 스택

| 구분 | 기술 |
|---|---|
| **Frontend** | Expo (React Native), Expo Router, TypeScript, React Native Web |
| **Backend** | Node.js, Express, JWT, bcryptjs, sharp |
| **Database** | MySQL (AWS RDS) |
| **Infra** | AWS EC2, PM2 (Express API + Expo Web 정적 배포 통합) |
| **External API** | Google Gemini API, 식품의약품안전처 공공데이터 OpenAPI |

---

## 저장소 구조

| 경로 | 역할 |
|---|---|
| `src/app/` | Expo Router 기반 5대 탭(`(tabs)/`) 및 온보딩·상세·입력 서브 화면 |
| `src/features/` | 도메인별 컴포넌트·비즈니스 로직(`medication`, `claim`, `insurance`, `rewards`) |
| `src/components/` | 공용 UI 컴포넌트(건강 위젯, 전역 다이얼로그, 상단 바 등) |
| `src/lib/` | API 클라이언트(`api.ts`, 배포 웹/로컬 개발 환경 자동 감지) 및 포맷 유틸 |
| `server/index.js` | Express 서버 진입점, 인증·홈·건강 라우트, 자동 DB 스키마 초기화, 웹 정적 서빙 |
| `server/routes/` | 도메인별 REST API 라우터(`medication.js`, `claims.js`, `insurance.js`, `rewards.js`) |
| `server/lib/gemini.js` | Google Gemini Vision / JSON 공용 호출 및 모델 자동 폴백 유틸 |

---

## 로컬 실행 방법

### 1. 저장소 클론
```bash
git clone https://github.com/seoyuni915/MEDI-CARE.git
cd MEDI-CARE
```

### 2. 백엔드 환경변수 설정 (`server/.env`)
```env
PORT=3000
DB_HOST=your_db_host
DB_PORT=3306
DB_USER=your_db_user
DB_PASSWORD=your_db_password
DB_NAME=medicare
JWT_SECRET=your_jwt_secret
GEMINI_API_KEY=your_gemini_api_key
MFDS_SERVICE_KEY=your_mfds_service_key
```

### 3. 백엔드 서버 실행
```bash
cd server
npm install
node index.js
```

### 4. 프론트엔드 실행 (새 터미널)
```bash
npm install
npx expo start
```
- 웹 실행: 터미널에서 `w` 입력
- 모바일 테스트: Expo Go 앱으로 QR 코드 스캔

---

## 팀원 소개 — Team Ctrl+Z

| 이름 | 주요 역할 | 세부 담당 |
|---|---|---|
| **김서윤** | PM · Figma · Backend | 프로젝트 총괄, 화면 설계(Figma), 백엔드 연동 |
| **최원** | Frontend · DB | 프론트엔드 구현, 논리·물리 ERD 및 DB 설계 |
| **엄지원** | FSD · Backend · DB | 기능명세서(FSD) 작성, 백엔드 및 DB 설계 |
| **송희수** | AI · UI/UX · QA · PPT | AI 활용 방안 정리, UI/UX 보완, QA 및 발표자료(PPT) 제작 |

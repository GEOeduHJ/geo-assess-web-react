# GeoAssess — 지리과 자동 채점 (React)

React와 Vite로 만든 지리과 서술형·백지도 답안 평가 도구입니다. 화면, 파일 처리와 채점 요청은 브라우저에서 동작합니다.

## 배포

이 저장소는 GitHub Actions로 GitHub Pages에 배포합니다. `main` 브랜치에 push하면 앱을 빌드하고 Pages에 게시합니다.

배포 주소: https://geoeduhj.github.io/geo-assess-web-react/

저장소의 **Settings → Pages → Build and deployment → Source**가 **GitHub Actions**로 설정되어 있어야 합니다.

## 로컬 실행

Node.js가 설치된 환경에서 실행합니다.

```sh
npm ci
npm run dev
```

배포 파일은 `npm run build`로 `dist/`에 생성됩니다.

## 기능

- 서술형 답안 XLSX/XLS 업로드 및 백지도형 이미지 업로드
- 평가 요소와 점수 기준을 편집하는 루브릭, 예시 루브릭, JSON 가져오기·내보내기
- 순차 채점, 진행률 표시, 중단 및 실패 항목 재시도
- 기준별 점수와 판단 근거, 종합 피드백, 결과 분석과 Excel 내보내기
- 고정 모델: `gpt-6-luna`, 추론 강도 `high`

RAG와 다른 모델 선택 기능은 포함하지 않습니다.

## API 키와 데이터

OpenAI API 키를 앱 화면에 입력합니다. 키는 브라우저 메모리에만 유지되고 새로고침하면 사라집니다. 브라우저가 OpenAI Responses API를 직접 호출하며 앱 서버로 키를 보내지 않습니다. 채점 시 답안 텍스트 또는 지도 이미지가 OpenAI로 전송되며 사용량은 해당 키의 계정에 청구됩니다. 개인정보가 포함된 학생 자료를 처리하기 전에 필요한 비식별 조치를 해주세요.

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
- 모델 제공자 선택: OpenAI `gpt-6-luna` 또는 Groq `openai/gpt-oss-120b`
- 두 모델 모두 추론 강도 `high`로 요청

RAG와 다른 모델 선택 기능은 포함하지 않습니다. Groq `openai/gpt-oss-120b`는 텍스트 전용이므로 백지도 이미지 채점에는 OpenAI를 선택해야 합니다. Groq 모델은 [Groq 모델 문서](https://console.groq.com/docs/model/openai/gpt-oss-120b), 이미지 입력 제한은 [Groq Vision 문서](https://console.groq.com/docs/vision)에서 확인할 수 있습니다.

## 샘플 채점 자료

- `examples/text/`: 남아시아 여름 계절풍 서술형 답안 5개가 들어 있는 Excel 파일과 예시 루브릭
- `examples/map/`: 한반도 여름 계절풍 백지도 답안 5개, 모범 답안 이미지, 학생 목록 Excel과 예시 루브릭
- 각 폴더의 `README.md`에 업로드 순서를 적었습니다. 샘플 지도는 채점 기능 확인용 개략도입니다.

## API 키와 데이터

앱 화면에서 제공자를 고르고 해당 서비스의 API 키를 입력합니다. 키는 브라우저 메모리에만 유지되고 새로고침하면 사라집니다. 브라우저가 선택한 제공자의 API를 직접 호출하며 앱 서버로 키를 보내지 않습니다. 채점 시 답안 텍스트 또는 지도 이미지가 제공자에게 전송되고 사용량은 해당 키 계정에 청구됩니다. 개인정보가 포함된 학생 자료를 처리하기 전에 필요한 비식별 조치를 해주세요.

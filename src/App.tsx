import { useMemo, useRef, useState } from "react";
import {
  AlertTriangle, ArrowLeft, ArrowRight, Check, ChevronRight, ClipboardList,
  Download, Eye, EyeOff, FileImage, FileSpreadsheet, KeyRound, LoaderCircle,
  LockKeyhole, MapPinned, Plus, RotateCcw, Search, ShieldCheck, Sparkles,
  Square, Trash2, Upload,
} from "lucide-react";
import type {
  Criterion, EvaluationElement, GradingResult, GradingType, Page, Provider, Rubric, StudentInput,
} from "./types";
import { exportResults } from "./lib/export";
import { gradeStudent, GROQ_MODEL, MODEL, REASONING_EFFORT } from "./lib/grading";
import { matchMapImages, readStudentSheet } from "./lib/parsers";

const blankRubric: Rubric = { name: "새 루브릭", elements: [] };

function makeElement(name = "새 평가 요소"): EvaluationElement {
  return {
    name,
    max_score: 2,
    criteria: [
      { score: 2, description: "기준을 충실히 충족함" },
      { score: 1, description: "기준을 일부 충족함" },
      { score: 0, description: "기준을 충족하지 못함" },
    ],
  };
}

function sampleRubric(): Rubric {
  return {
    name: "지리 서답형 예시 루브릭",
    elements: [
      {
        name: "계절풍의 이동 방향",
        max_score: 2,
        criteria: [
          { score: 2, description: "남서풍이 인도양에서 남아시아 대륙을 향하는 방향을 정확히 설명함" },
          { score: 1, description: "해양에서 대륙으로 향하는 흐름은 설명했으나 세부 방향이 부정확함" },
          { score: 0, description: "계절풍의 이동 방향을 반대로 설명하거나 핵심을 제시하지 못함" },
        ],
      },
      {
        name: "지리적 근거",
        max_score: 2,
        criteria: [
          { score: 2, description: "계절에 따른 기압 차이 또는 지리적 조건을 근거로 설명함" },
          { score: 1, description: "관련 근거를 제시했으나 설명이 불완전함" },
          { score: 0, description: "관련 근거가 없거나 지리적으로 타당하지 않음" },
        ],
      },
    ],
  };
}

function relativeGrades(results: GradingResult[]): GradingResult[] {
  const successful = results.filter((result) => result.status === "success");
  const sorted = [...successful].sort((a, b) => b.percentage - a.percentage);
  const grades = new Map<string, string>();
  let index = 0;
  while (index < sorted.length) {
    let end = index + 1;
    while (end < sorted.length && sorted[end].percentage === sorted[index].percentage) end += 1;
    const percentile = index / Math.max(sorted.length, 1) * 100;
    const grade = percentile < 10 ? "1" : percentile < 34 ? "2" : percentile < 66 ? "3" : percentile < 87 ? "4" : "5";
    sorted.slice(index, end).forEach((result) => grades.set(result.id, grade));
    index = end;
  }
  return results.map((result) => ({ ...result, grade_letter: grades.get(result.id) || "—" }));
}

function formatDuration(seconds: number): string {
  if (seconds < 60) return Math.round(seconds) + "초";
  return Math.floor(seconds / 60) + "분 " + Math.round(seconds % 60) + "초";
}

function App() {
  const [page, setPage] = useState<Page>("setup");
  const [type, setType] = useState<GradingType>("descriptive");
  const [provider, setProvider] = useState<Provider>("openai");
  const [openAiKey, setOpenAiKey] = useState("");
  const [groqKey, setGroqKey] = useState("");
  const apiKey = provider === "openai" ? openAiKey : groqKey;
  const setApiKey = provider === "openai" ? setOpenAiKey : setGroqKey;
  const selectedModel = provider === "openai" ? MODEL : GROQ_MODEL;
  const [showKey, setShowKey] = useState(false);
  const [students, setStudents] = useState<StudentInput[]>([]);
  const [studentFileName, setStudentFileName] = useState("");
  const [referenceImage, setReferenceImage] = useState<File>();
  const [imagesName, setImagesName] = useState("");
  const [rubric, setRubric] = useState<Rubric>(blankRubric);
  const [results, setResults] = useState<GradingResult[]>([]);
  const [progress, setProgress] = useState({ done: 0, total: 0, current: "" });
  const [isGrading, setIsGrading] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState<string>();
  const stopRequested = useRef(false);
  const activeController = useRef<AbortController>();

  const successful = results.filter((result) => result.status === "success");
  const average = successful.length
    ? successful.reduce((sum, result) => sum + result.percentage, 0) / successful.length
    : 0;
  const averageDuration = successful.length
    ? successful.reduce((sum, result) => sum + result.grading_time_seconds, 0) / successful.length
    : 0;
  const remainingEstimate = Math.max(0, progress.total - progress.done) * averageDuration;
  const filteredResults = useMemo(() => results.filter((result) =>
    (result.student_name + " " + result.student_class_number).toLowerCase().includes(query.toLowerCase())
  ), [results, query]);
  const selectedResult = results.find((result) => result.id === selected);

  function changeType(nextType: GradingType) {
    students.forEach((student) => {
      if (student.imageUrl) URL.revokeObjectURL(student.imageUrl);
    });
    setType(nextType);
    setStudents([]);
    setStudentFileName("");
    setReferenceImage(undefined);
    setImagesName("");
    setRubric(blankRubric);
    setResults([]);
    setQuery("");
    setPage("setup");
    setError("");
    setNotice("");
  }

  async function loadStudentFile(file?: File) {
    if (!file) return;
    setError("");
    setNotice("");
    try {
      const parsed = await readStudentSheet(file, type);
      setStudents(parsed);
      setStudentFileName(file.name);
      setResults([]);
      setNotice(parsed.length + "명의 학생 데이터를 불러왔습니다.");
    } catch (reason) {
      setStudents([]);
      setStudentFileName("");
      setError(reason instanceof Error ? reason.message : "Excel 파일을 읽지 못했습니다.");
    }
  }

  function loadMapImages(list: FileList | null) {
    if (!list) return;
    const files = Array.from(list);
    setImagesName(files.length + "개 이미지 선택됨");
    setError("");
    if (students.length) {
      try {
        setStudents(matchMapImages(students, files));
        setNotice("학생별 답안 이미지를 연결했습니다.");
      } catch (reason) {
        setError(reason instanceof Error ? reason.message : "이미지 연결에 실패했습니다.");
      }
    }
  }

  function continueToRubric() {
    if (type === "map" && students.length && imagesName) {
      const images = document.querySelector<HTMLInputElement>("#student-images")?.files;
      if (images) {
        try { setStudents(matchMapImages(students, Array.from(images))); }
        catch (reason) {
          setError(reason instanceof Error ? reason.message : "이미지 연결에 실패했습니다.");
          return;
        }
      }
    }
    setError("");
    setPage("rubric");
  }

  function canContinueSetup() {
    return !(provider === "groq" && type === "map") && students.length > 0 &&
      (type === "descriptive" || (Boolean(referenceImage) && Boolean(imagesName)));
  }

  function updateElement(index: number, patch: Partial<EvaluationElement>) {
    setRubric((current) => {
      const elements = current.elements.map((element, elementIndex) => {
        if (elementIndex !== index) return element;
        const updated = { ...element, ...patch };
        return { ...updated, max_score: Math.max(0, ...updated.criteria.map((criterion) => Number(criterion.score) || 0)) };
      });
      return { ...current, elements };
    });
  }

  function updateCriterion(elementIndex: number, criterionIndex: number, patch: Partial<Criterion>) {
    setRubric((current) => ({
      ...current,
      elements: current.elements.map((element, index) => {
        if (index !== elementIndex) return element;
        const criteria = element.criteria.map((criterion, ci) => ci === criterionIndex ? { ...criterion, ...patch } : criterion);
        return { ...element, criteria, max_score: Math.max(0, ...criteria.map((criterion) => Number(criterion.score) || 0)) };
      }),
    }));
  }

  function saveRubric() {
    const blob = new Blob([JSON.stringify(rubric, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = (rubric.name || "rubric").replace(/[^\w가-힣-]+/g, "_") + ".json";
    anchor.click();
    URL.revokeObjectURL(url);
  }

  async function loadRubric(file?: File) {
    if (!file) return;
    try {
      const parsed = JSON.parse(await file.text()) as Rubric;
      if (!parsed.name || !Array.isArray(parsed.elements)) throw new Error("루브릭 파일 구조가 올바르지 않습니다.");
      setRubric({
        ...parsed,
        elements: parsed.elements.map((element) => ({
          ...element,
          max_score: Math.max(0, ...element.criteria.map((criterion) => Number(criterion.score) || 0)),
        })),
      });
      setNotice("루브릭을 불러왔습니다.");
      setError("");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "루브릭 파일을 읽지 못했습니다.");
    }
  }

  function buildResult(student: StudentInput, scored: Awaited<ReturnType<typeof gradeStudent>>, duration: number): GradingResult {
    const totalScore = scored.element_scores.reduce((sum, score) => sum + score.score, 0);
    const totalMax = scored.element_scores.reduce((sum, score) => sum + score.max_score, 0);
    return {
      id: student.id,
      student_name: student.name,
      student_class_number: student.studentClass,
      original_answer: type === "map" ? "[백지도 답안 이미지]" : student.answer,
      element_scores: scored.element_scores,
      total_score: totalScore,
      total_max_score: totalMax,
      percentage: totalMax ? totalScore / totalMax * 100 : 0,
      grade_letter: "—",
      grading_time_seconds: duration,
      graded_at: new Date().toISOString(),
      overall_feedback: scored.overall_feedback,
      status: "success",
      error_message: "",
    };
  }

  function failedResult(student: StudentInput, reason: unknown): GradingResult {
    return {
      id: student.id,
      student_name: student.name,
      student_class_number: student.studentClass,
      original_answer: type === "map" ? "[백지도 답안 이미지]" : student.answer,
      element_scores: [],
      total_score: 0,
      total_max_score: 0,
      percentage: 0,
      grade_letter: "—",
      grading_time_seconds: 0,
      graded_at: new Date().toISOString(),
      overall_feedback: "",
      status: "failed",
      error_message: reason instanceof Error ? reason.message : "채점 중 오류가 발생했습니다.",
    };
  }

  async function gradeOne(student: StudentInput): Promise<GradingResult> {
    const controller = new AbortController();
    activeController.current = controller;
    const start = performance.now();
    try {
      let lastError: unknown;
      for (let attempt = 0; attempt <= 3; attempt += 1) {
        try {
          const scored = await gradeStudent(provider, apiKey.trim(), type, rubric, student, referenceImage, controller.signal);
          return buildResult(student, scored, (performance.now() - start) / 1000);
        } catch (reason) {
          lastError = reason;
          if (controller.signal.aborted || attempt === 3) break;
          await new Promise((resolve) => window.setTimeout(resolve, 1000 * Math.pow(2, attempt)));
        }
      }
      const failed = failedResult(student, lastError);
      failed.grading_time_seconds = (performance.now() - start) / 1000;
      return failed;
    } finally {
      activeController.current = undefined;
    }
  }

  async function startGrading() {
    if (!apiKey.trim()) {
      setError("사이드바에 선택한 서비스의 API 키를 입력해주세요.");
      return;
    }
    if (provider === "groq" && type === "map") {
      setError("Groq의 openai/gpt-oss-120b는 이미지 입력을 지원하지 않습니다. 지도 답안 채점은 OpenAI를 선택해주세요.");
      return;
    }
    if (!rubric.elements.length || rubric.elements.some((element) =>
      !element.name.trim() || !element.criteria.length ||
      element.criteria.some((criterion) => !Number.isInteger(Number(criterion.score)) || Number(criterion.score) < 0 || !criterion.description.trim())
    )) {
      setError("평가 요소와 점수별 채점 기준을 모두 입력해주세요.");
      return;
    }
    if (new Set(rubric.elements.map((element) => element.name.trim())).size !== rubric.elements.length) {
      setError("평가 요소 이름이 중복되어 있습니다. 각각 다른 이름을 입력해주세요.");
      return;
    }
    setError("");
    setNotice("");
    stopRequested.current = false;
    setIsGrading(true);
    setResults([]);
    setPage("grading");
    setProgress({ done: 0, total: students.length, current: "" });
    const graded: GradingResult[] = [];

    for (let index = 0; index < students.length; index += 1) {
      if (stopRequested.current) break;
      const student = students[index];
      setProgress({ done: index, total: students.length, current: student.name });
      const result = await gradeOne(student);
      graded.push(result);
      setResults(relativeGrades([...graded]));
      setProgress({ done: index + 1, total: students.length, current: "" });
      if (result.status === "failed" && result.error_message === "The operation was aborted.") break;
    }

    setResults(relativeGrades(graded));
    setIsGrading(false);
    setPage("results");
  }

  function stopGrading() {
    stopRequested.current = true;
    activeController.current?.abort();
    setNotice("현재 요청을 멈추고 완료된 결과를 보존합니다.");
  }

  async function retryFailed() {
    if (!apiKey.trim()) {
      setError("사이드바에 선택한 서비스의 API 키를 입력해주세요.");
      return;
    }
    const failed = results.filter((result) => result.status === "failed");
    if (!failed.length) return;
    setError("");
    setIsGrading(true);
    stopRequested.current = false;
    const retryResults = [...results];
    for (let index = 0; index < failed.length; index += 1) {
      if (stopRequested.current) break;
      const old = failed[index];
      const student = students.find((item) => item.id === old.id);
      if (!student) continue;
      setProgress({ done: index, total: failed.length, current: student.name });
      const next = await gradeOne(student);
      const resultIndex = retryResults.findIndex((item) => item.id === old.id);
      retryResults[resultIndex] = next;
      setResults(relativeGrades([...retryResults]));
      setProgress({ done: index + 1, total: failed.length, current: "" });
    }
    setResults(relativeGrades(retryResults));
    setIsGrading(false);
  }

  const pageItems: Array<{ id: Page; label: string; icon: string }> = [
    { id: "setup", label: "채점 설정", icon: "01" },
    { id: "rubric", label: "평가 루브릭", icon: "02" },
    { id: "grading", label: "채점 실행", icon: "03" },
    { id: "results", label: "결과 분석", icon: "04" },
  ];
  const pageIndex = pageItems.findIndex((item) => item.id === page);

  function goTo(target: Page) {
    if (target === "setup") setPage("setup");
    if (target === "rubric" && students.length) setPage("rubric");
    if (target === "grading" && students.length && rubric.elements.length) setPage("grading");
    if (target === "results" && results.length) setPage("results");
  }

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <div className="brand">
          <div className="brand-mark"><MapPinned size={19} /></div>
          <div><div className="brand-name">GeoAssess</div><div className="brand-sub">GEOGRAPHY ASSESSMENT</div></div>
        </div>

        <div>
          <div className="side-label">WORKFLOW</div>
          <nav className="side-nav" aria-label="채점 단계">
            {pageItems.map((item, index) => (
              <button key={item.id} className={"nav-item " + (page === item.id ? "active " : "") + (index < pageIndex ? "done" : "")}
                onClick={() => goTo(item.id)} type="button">
                <span className="nav-number">{index < pageIndex ? <Check size={12} /> : item.icon}</span>{item.label}
              </button>
            ))}
          </nav>
        </div>

        <div className="side-bottom">
          <div className="provider-box">
            <label className="key-label" htmlFor="provider-select">모델 제공자</label>
            <select id="provider-select" className="provider-select" value={provider}
              onChange={(event) => setProvider(event.target.value as Provider)} disabled={isGrading}>
              <option value="openai">OpenAI · {MODEL}</option>
              <option value="groq">Groq · {GROQ_MODEL}</option>
            </select>
          </div>
          <div className="key-box">
            <label className="key-label" htmlFor="api-key"><span><KeyRound size={13} style={{ verticalAlign: "-2px", marginRight: 5 }} />{provider === "openai" ? "OpenAI API 키" : "Groq API 키"}</span>
              <button className="icon-button key-eye" type="button" onClick={() => setShowKey((value) => !value)} aria-label={showKey ? "키 숨기기" : "키 보이기"}>
                {showKey ? <EyeOff size={13} /> : <Eye size={13} />}
              </button>
            </label>
            <input id="api-key" className="key-input" type={showKey ? "text" : "password"} placeholder={provider === "openai" ? "sk-…" : "gsk_…"} value={apiKey}
              onChange={(event) => setApiKey(event.target.value)} autoComplete="off" spellCheck={false} />
            <div className="key-hint">키는 저장되지 않습니다. 채점 요청은 브라우저에서 {provider === "openai" ? "OpenAI" : "Groq"}로 직접 전송됩니다.</div>
            {provider === "groq" && <div className="key-hint provider-note">GPT-OSS 120B는 텍스트 전용입니다. 이미지 채점은 OpenAI를 선택하세요.</div>}
          </div>
          <div className="model-pill"><span className="model-dot" />{selectedModel}<span className="model-effort">· {REASONING_EFFORT}</span></div>
        </div>
      </aside>

      <main className="main">
        <div className="main-inner">
          <div className="topline">
            <div className="crumb">ASSESSMENT / {pageItems[pageIndex]?.label.toUpperCase()}</div>
            <div className={"status-badge " + (apiKey.trim() ? "ready" : "")}>
              {apiKey.trim() ? <ShieldCheck size={13} /> : <LockKeyhole size={13} />}
              {apiKey.trim() ? "API 키 입력됨" : "API 키 필요"}
            </div>
          </div>

          {error && <div className="alert error"><AlertTriangle size={14} /> {error}</div>}
          {notice && <div className="toast">{notice}</div>}

          {page === "setup" && (
            <>
              <div className="eyebrow">GEOGRAPHY · AI ASSESSMENT</div>
              <h1>채점 흐름을 시작합니다</h1>
              <p className="lead">평가 유형과 학생 답안을 불러오고, 지리 학습 목표에 맞는 루브릭을 설정하세요.</p>
              {provider === "groq" && type === "map" && <div className="alert warn provider-note-main">선택한 Groq 모델은 이미지 입력을 지원하지 않습니다. 이미지 답안 채점에는 OpenAI를 선택하세요.</div>}

              <section className="card">
                <div className="card-head"><div><div className="card-title">01 · 채점 유형</div><div className="card-sub">답안 형식에 맞는 평가 방식을 선택합니다.</div></div></div>
                <div className="type-grid">
                  <button className={"type-card " + (type === "descriptive" ? "selected" : "")} onClick={() => changeType("descriptive")} type="button">
                    <div className="type-icon">✍️</div><div className="type-name">서술형 답안</div><div className="type-desc">Excel에 정리된 학생의 텍스트 답안을 평가합니다.</div>
                  </button>
                  <button className={"type-card " + (type === "map" ? "selected" : "")} onClick={() => changeType("map")} type="button">
                    <div className="type-icon">🗺️</div><div className="type-name">백지도형 답안</div><div className="type-desc">모범 지도와 학생별 답안 이미지의 공간 표현을 비교합니다.</div>
                  </button>
                </div>
              </section>

              <section className="card">
                <div className="card-head"><div><div className="card-title">02 · 답안 자료</div><div className="card-sub">브라우저에서 파일을 읽어 학생별 채점 대상으로 구성합니다.</div></div></div>
                <div className="upload-grid">
                  <label className="dropzone">
                    <Upload className="drop-icon" size={18} />
                    <span className="drop-title">{type === "descriptive" ? "학생 답안 Excel" : "학생 목록 Excel"}</span>
                    <span className="drop-hint">{type === "descriptive" ? "학생 이름 · 반 · 답안 열 포함" : "학생 이름 · 반 열 포함"} · XLSX, XLS</span>
                    <input type="file" accept=".xlsx,.xls" onChange={(event) => void loadStudentFile(event.target.files?.[0])} />
                    {studentFileName && <span className="file-state"><Check size={12} /> {studentFileName} · {students.length}명</span>}
                  </label>

                  {type === "map" && (
                    <>
                      <label className="dropzone">
                        <FileImage className="drop-icon" size={18} />
                        <span className="drop-title">모범 답안 이미지</span>
                        <span className="drop-hint">JPG, PNG, BMP</span>
                        <input type="file" accept=".jpg,.jpeg,.png,.bmp" onChange={(event) => setReferenceImage(event.target.files?.[0])} />
                        {referenceImage && <span className="file-state"><Check size={12} /> {referenceImage.name}</span>}
                      </label>
                      <label className="dropzone">
                        <FileImage className="drop-icon" size={18} />
                        <span className="drop-title">학생 답안 이미지</span>
                        <span className="drop-hint">파일명에 학생 이름 포함 · 여러 파일 선택</span>
                        <input id="student-images" type="file" accept=".jpg,.jpeg,.png,.bmp" multiple
                          onChange={(event) => loadMapImages(event.target.files)} />
                        {imagesName && <span className="file-state"><Check size={12} /> {imagesName}</span>}
                      </label>
                    </>
                  )}
                </div>
                {type === "map" && (
                  <div className="alert info">모범 답안과 학생 답안 이미지는 OpenAI 모델에 입력됩니다. 이름과 반 정보는 모델 요청에 포함되지 않습니다.</div>
                )}
                {type === "descriptive" && (
                  <div className="alert info">Excel 열 이름은 ‘학생 이름’, ‘반’, ‘답안’을 권장합니다. ‘이름’, ‘Student Name’, ‘Class’, ‘Answer’도 읽을 수 있습니다.</div>
                )}
                {students.length > 0 && (
                  <div className="preview-block">
                    <div className="preview-label">학생 미리보기 <span>{students.length}명</span></div>
                    <div className="table-wrap">
                      <table><thead><tr><th>학생</th><th>반</th><th>{type === "map" ? "이미지" : "답안 미리보기"}</th></tr></thead>
                        <tbody>{students.slice(0, 4).map((student) => <tr key={student.id}>
                          <td>{student.name}</td><td>{student.studentClass}</td>
                          <td className="muted">{type === "map" ? student.image?.name || "파일 미연결" : student.answer.slice(0, 90) + (student.answer.length > 90 ? "…" : "")}</td>
                        </tr>)}</tbody>
                      </table>
                    </div>
                  </div>
                )}
                <div className="actions"><button className="button primary" disabled={!canContinueSetup()} onClick={continueToRubric} type="button">루브릭 설정 <ChevronRight size={14} /></button></div>
              </section>
            </>
          )}

          {page === "rubric" && (
            <>
              <div className="eyebrow">RUBRIC BUILDER</div>
              <h1>평가 기준을 구체화합니다</h1>
              <p className="lead">학습 목표에 맞는 평가 요소와 점수별 관찰 기준을 작성합니다. 판단 근거는 각 기준에 따라 생성됩니다.</p>
              <section className="card">
                <div className="card-head"><div><div className="card-title">루브릭 구성</div><div className="card-sub">평가 요소 {rubric.elements.length}개 · 총점 {rubric.elements.reduce((sum, element) => sum + element.max_score, 0)}점</div></div>
                  <div className="button-row">
                    <button className="button small" onClick={() => { setRubric(sampleRubric()); setError(""); }} type="button">예시 불러오기</button>
                    <label className="button small file-button">루브릭 열기<input type="file" accept=".json" onChange={(event) => void loadRubric(event.target.files?.[0])} /></label>
                    <button className="button small" disabled={!rubric.elements.length} onClick={saveRubric} type="button"><Download size={12} /> 저장</button>
                  </div>
                </div>
                <label className="field-label">루브릭 이름<input className="input" value={rubric.name} onChange={(event) => setRubric({ ...rubric, name: event.target.value })} /></label>

                {rubric.elements.map((element, index) => (
                  <div className="rubric-element" key={index}>
                    <div className="rubric-element-head">
                      <input className="input" value={element.name} placeholder="평가 요소명" onChange={(event) => updateElement(index, { name: event.target.value })} />
                      <span className="rubric-meta">최대 {element.max_score}점</span>
                      <button className="icon-button remove-button" type="button" title="평가 요소 삭제"
                        onClick={() => setRubric({ ...rubric, elements: rubric.elements.filter((_, itemIndex) => itemIndex !== index) })}><Trash2 size={14} /></button>
                    </div>
                    <div className="criteria-heading">점수별 채점 기준</div>
                    {element.criteria.map((criterion, criterionIndex) => (
                      <div className="criteria-row" key={criterionIndex}>
                        <label className="score-input"><span>점수</span><input className="input" type="number" min="0" max="100" value={criterion.score}
                          onChange={(event) => updateCriterion(index, criterionIndex, { score: Number(event.target.value) })} /></label>
                        <textarea className="textarea criterion-text" value={criterion.description} placeholder="이 점수를 부여하는 관찰 가능한 기준을 작성하세요."
                          onChange={(event) => updateCriterion(index, criterionIndex, { description: event.target.value })} />
                        <button className="icon-button remove-button" type="button" title="기준 삭제"
                          onClick={() => updateElement(index, { criteria: element.criteria.filter((_, ci) => ci !== criterionIndex) })}><Trash2 size={14} /></button>
                      </div>
                    ))}
                    <button className="text-button" type="button" onClick={() => updateElement(index, { criteria: [...element.criteria, { score: 0, description: "" }] })}>
                      <Plus size={13} /> 채점 기준 추가
                    </button>
                  </div>
                ))}
                <button className="add-element" type="button" onClick={() => setRubric({ ...rubric, elements: [...rubric.elements, makeElement()] })}>
                  <Plus size={15} /> 평가 요소 추가
                </button>
                <div className="alert warn"><AlertTriangle size={13} /> 루브릭 기준으로 생성된 자동 점수입니다. 채점 후 답안과 판단 근거를 확인하세요.</div>
                <div className="actions">
                  <button className="button" onClick={() => setPage("setup")} type="button"><ArrowLeft size={14} /> 이전</button>
                  <button className="button primary" disabled={!rubric.elements.length || isGrading} onClick={startGrading} type="button"><Sparkles size={14} /> 채점 시작</button>
                </div>
              </section>
            </>
          )}

          {page === "grading" && (
            <>
              <div className="eyebrow">GRADING RUN</div>
              <h1>학생 답안을 순차 채점합니다</h1>
              <p className="lead">고정 모델 {MODEL} · 추론 강도 {REASONING_EFFORT} · {students.length}명</p>
              <section className="card grading-card">
                <div className="progress-head"><span>{isGrading ? "채점 진행 중" : "채점 대기"}</span><span>{progress.done} / {progress.total}</span></div>
                <div className="progress-track"><div className="progress-fill" style={{ width: (progress.total ? progress.done / progress.total * 100 : 0) + "%" }} /></div>
                <div className="current-student">{isGrading ? <><LoaderCircle size={16} className="spin" /> {progress.current || "다음 답안 준비 중"}</> : "채점을 시작하면 진행 상황이 표시됩니다."}</div>
                <div className="retry-note">요청 오류가 발생하면 최대 3회 자동 재시도합니다. 중단하면 현재 요청을 취소하고 완료 결과를 보존합니다.
                  {isGrading && progress.done > 0 && averageDuration > 0 ? " 예상 남은 시간 " + formatDuration(remainingEstimate) : ""}
                </div>
                <div className="grading-summary">
                  <div><span>완료</span><strong>{results.filter((item) => item.status === "success").length}</strong></div>
                  <div><span>오류</span><strong>{results.filter((item) => item.status === "failed").length}</strong></div>
                  <div><span>평균 처리시간</span><strong>{formatDuration(results.length ? results.reduce((sum, item) => sum + item.grading_time_seconds, 0) / results.length : 0)}</strong></div>
                </div>
                {results.length > 0 && <div className="table-wrap">
                  <table><thead><tr><th>학생</th><th>상태</th><th>점수</th></tr></thead><tbody>
                    {results.map((result) => <tr key={result.id}><td>{result.student_name}</td><td>{result.status === "success" ? "완료" : "오류"}</td>
                      <td>{result.status === "success" ? result.total_score + " / " + result.total_max_score : result.error_message}</td></tr>)}
                  </tbody></table>
                </div>}
                <div className="actions">
                  {isGrading && <button className="button danger" onClick={stopGrading} type="button"><Square size={13} /> 중단</button>}
                  {!isGrading && !results.length && <button className="button primary" onClick={startGrading} type="button"><Sparkles size={14} /> 채점 시작</button>}
                  {!!results.length && <button className="button primary" disabled={isGrading} onClick={() => setPage("results")} type="button">결과 보기 <ArrowRight size={14} /></button>}
                </div>
              </section>
            </>
          )}

          {page === "results" && (
            <>
              <div className="eyebrow">RESULTS & INSIGHTS</div>
              <div className="results-title-row"><div><h1>채점 결과를 살펴봅니다</h1><p className="lead">점수와 루브릭별 판단 근거를 확인하고, 결과 파일을 내려받으세요.</p></div>
                <button className="button primary" disabled={!results.length} onClick={() => exportResults(results)} type="button"><Download size={14} /> Excel 내보내기</button>
              </div>
              <div className="metric-grid">
                <div className="metric"><div className="metric-label">채점 학생</div><div className="metric-value">{results.length}</div></div>
                <div className="metric"><div className="metric-label">성공</div><div className="metric-value">{successful.length}</div></div>
                <div className="metric"><div className="metric-label">평균 점수</div><div className="metric-value">{average.toFixed(1)}<small>%</small></div></div>
                <div className="metric"><div className="metric-label">오류</div><div className="metric-value">{results.length - successful.length}</div></div>
              </div>
              <div className="result-layout">
                <section className="card">
                  <div className="card-head"><div><div className="card-title">학생별 결과</div><div className="card-sub">행을 선택하면 평가 요소와 판단 근거를 볼 수 있습니다.</div></div>
                    <div className="search-box"><Search size={14} /><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="학생 검색" /></div>
                  </div>
                  {results.length ? <div className="table-wrap"><table><thead><tr><th>학생</th><th>반</th><th>점수</th><th>등급</th><th>상태</th></tr></thead>
                    <tbody>{filteredResults.map((result) => <tr className="result-row" key={result.id} onClick={() => setSelected(selected === result.id ? undefined : result.id)}>
                      <td>{result.student_name}</td><td>{result.student_class_number}</td>
                      <td>{result.status === "success" ? result.total_score + " / " + result.total_max_score : "—"}</td>
                      <td>{result.grade_letter}</td><td>{result.status === "success" ? <span className="score-badge">완료</span> : <span className="error-badge">실패</span>}</td>
                    </tr>)}</tbody></table></div> : <div className="empty-state"><ClipboardList size={24} /><strong>아직 채점 결과가 없습니다</strong><span>답안을 업로드하고 채점을 시작하세요.</span></div>}
                  {selectedResult && <div className="detail-panel">
                    <div className="detail-top"><div><div className="detail-name">{selectedResult.student_name} <span>{selectedResult.student_class_number}반</span></div>
                      <div className="detail-score">{selectedResult.total_score}<small> / {selectedResult.total_max_score}</small></div></div><button className="icon-button" onClick={() => setSelected(undefined)} type="button" aria-label="상세 닫기">×</button></div>
                    {selectedResult.status === "failed" ? <div className="alert error">{selectedResult.error_message}</div> : <>
                      {type === "map" && students.find((student) => student.id === selectedResult.id)?.imageUrl
                        ? <img className="result-image" src={students.find((student) => student.id === selectedResult.id)?.imageUrl} alt={selectedResult.student_name + " 백지도 답안"} />
                        : <div className="student-answer"><div className="section-kicker">학생 답안</div><p>{selectedResult.original_answer}</p></div>}
                      {selectedResult.element_scores.map((score) => <div className="detail-element" key={score.element_name}>
                        <div className="detail-element-title"><span>{score.element_name}</span><span>{score.score} / {score.max_score}</span></div>
                        <div className="detail-text">{score.reasoning}</div>
                      </div>)}
                      <div className="feedback-box"><div className="section-kicker">종합 피드백</div><div className="detail-text">{selectedResult.overall_feedback}</div></div>
                    </>}
                  </div>}
                </section>
                <section className="card">
                  <div className="card-head"><div><div className="card-title">등급 분포</div><div className="card-sub">성공한 채점 결과 기준</div></div></div>
                  <div className="grade-bars">{["1", "2", "3", "4", "5"].map((grade) => {
                    const count = successful.filter((result) => result.grade_letter === grade).length;
                    const width = successful.length ? count / successful.length * 100 : 0;
                    return <div className="grade-row" key={grade}><span>{grade}등급</span><div className="grade-track"><div className="grade-bar" style={{ width: width + "%" }} /></div><strong>{count}명</strong></div>;
                  })}</div>
                  <div className="divider" />
                  <div className="element-averages">
                    <div className="card-title">평가 요소별 평균</div>
                    {rubric.elements.map((element) => {
                      const scores = successful.flatMap((result) => result.element_scores.filter((score) => score.element_name === element.name));
                      const pct = scores.length ? scores.reduce((sum, score) => sum + score.score / Math.max(score.max_score, 1) * 100, 0) / scores.length : 0;
                      return <div className="element-average" key={element.name}><div><span>{element.name}</span><strong>{pct.toFixed(0)}%</strong></div>
                        <div className="progress-track"><div className="progress-fill" style={{ width: pct + "%" }} /></div></div>;
                    })}
                  </div>
                  {results.some((result) => result.status === "failed") && <button className="button retry-button" disabled={isGrading} onClick={retryFailed} type="button"><RotateCcw size={13} /> 실패 학생 재시도</button>}
                </section>
              </div>
              <div className="actions"><button className="button" onClick={() => setPage("setup")} type="button"><ArrowLeft size={14} /> 새 채점 설정</button></div>
            </>
          )}

          <footer className="footer-note"><span>GEOGRAPHY ASSESSMENT WORKSPACE</span><span>AI 채점 결과는 평가 기준과 학생 답안을 함께 검토해 주세요.</span></footer>
        </div>
      </main>
    </div>
  );
}

export default App;

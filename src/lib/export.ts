import * as XLSX from "xlsx";
import type { GradingResult } from "../types";

export function exportResults(results: GradingResult[]) {
  const workbook = XLSX.utils.book_new();
  const main = results.map((result) => {
    const row: Record<string, string | number> = {
      "학생명": result.student_name,
      "반": result.student_class_number,
      "상태": result.status === "success" ? "완료" : "실패",
      "원본답안": result.original_answer,
      "총점": result.total_score,
      "만점": result.total_max_score,
      "백분율": Number(result.percentage.toFixed(1)),
      "등급": result.grade_letter,
      "채점시간(초)": Number(result.grading_time_seconds.toFixed(1)),
      "전체피드백": result.overall_feedback,
      "오류메시지": result.error_message,
    };
    result.element_scores.forEach((score) => {
      row[score.element_name + "_점수"] = score.score;
      row[score.element_name + "_만점"] = score.max_score;
      row[score.element_name + "_판단근거"] = score.reasoning;
    });
    return row;
  });
  XLSX.utils.book_append_sheet(workbook, XLSX.utils.json_to_sheet(main), "채점결과");

  const details = results.flatMap((result) => result.element_scores.map((score) => ({
    "학생명": result.student_name,
    "반": result.student_class_number,
    "평가요소": score.element_name,
    "획득점수": score.score,
    "만점": score.max_score,
    "판단근거": score.reasoning,
    "전체피드백": result.overall_feedback,
  })));
  XLSX.utils.book_append_sheet(workbook, XLSX.utils.json_to_sheet(details), "평가요소별상세");

  const successful = results.filter((result) => result.status === "success");
  const percentages = successful.map((result) => result.percentage).sort((a, b) => a - b);
  const times = successful.map((result) => result.grading_time_seconds);
  const mean = percentages.length ? percentages.reduce((sum, value) => sum + value, 0) / percentages.length : 0;
  const middle = Math.floor(percentages.length / 2);
  const median = percentages.length
    ? percentages.length % 2 ? percentages[middle] : (percentages[middle - 1] + percentages[middle]) / 2
    : 0;
  const deviation = percentages.length > 1
    ? Math.sqrt(percentages.reduce((sum, value) => sum + Math.pow(value - mean, 2), 0) / (percentages.length - 1))
    : 0;
  const summary = [
    { 항목: "전체 학생 수", 값: results.length },
    { 항목: "채점 성공", 값: successful.length },
    { 항목: "채점 실패", 값: results.length - successful.length },
    { 항목: "평균 점수(%)", 값: Number(mean.toFixed(1)) },
    { 항목: "중앙값(%)", 값: Number(median.toFixed(1)) },
    { 항목: "표준편차", 값: Number(deviation.toFixed(1)) },
    { 항목: "평균 채점시간(초)", 값: times.length ? Number((times.reduce((sum, value) => sum + value, 0) / times.length).toFixed(1)) : 0 },
    { 항목: "총 채점시간(초)", 값: Number(times.reduce((sum, value) => sum + value, 0).toFixed(1)) },
    ...["1", "2", "3", "4", "5"].map((grade) => ({ 항목: grade + "등급", 값: successful.filter((result) => result.grade_letter === grade).length })),
  ];
  XLSX.utils.book_append_sheet(workbook, XLSX.utils.json_to_sheet(summary), "요약통계");
  const feedback = results.filter((result) => result.overall_feedback || result.element_scores.length).map((result) => ({
    "학생명": result.student_name,
    "반": result.student_class_number,
    "상태": result.status === "success" ? "완료" : "실패",
    "원본답안": result.original_answer,
    "전체피드백": result.overall_feedback,
    "점수": result.total_score + "/" + result.total_max_score,
    "백분율": Number(result.percentage.toFixed(1)),
  }));
  XLSX.utils.book_append_sheet(workbook, XLSX.utils.json_to_sheet(feedback), "상세피드백");
  XLSX.writeFile(workbook, "지리과_채점결과.xlsx");
}

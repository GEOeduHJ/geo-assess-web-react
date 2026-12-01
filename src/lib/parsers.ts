import * as XLSX from "xlsx";
import type { GradingType, StudentInput } from "../types";

const aliases: Record<string, string[]> = {
  name: ["학생 이름", "이름", "student", "student name"],
  studentClass: ["반", "class"],
  answer: ["답안", "answer"],
};

function columnValue(row: Record<string, unknown>, key: string): unknown {
  const wanted = aliases[key].map((value) => value.toLowerCase());
  const found = Object.keys(row).find((column) => wanted.includes(column.normalize("NFC").trim().toLowerCase()));
  return found ? row[found] : "";
}

function text(value: unknown): string {
  return value === null || value === undefined ? "" : String(value).normalize("NFC").trim();
}

export async function readStudentSheet(file: File, type: GradingType): Promise<StudentInput[]> {
  const workbook = XLSX.read(await file.arrayBuffer(), { type: "array" });
  const firstSheet = workbook.Sheets[workbook.SheetNames[0]];
  if (!firstSheet) throw new Error("Excel 파일에서 첫 번째 시트를 찾지 못했습니다.");
  const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(firstSheet, { defval: "" });
  if (!rows.length) throw new Error("Excel 파일에 학생 데이터가 없습니다.");

  const students = rows.map((row, index) => {
    const name = text(columnValue(row, "name"));
    const studentClass = text(columnValue(row, "studentClass"));
    const answer = type === "descriptive" ? text(columnValue(row, "answer")) : "";
    if (!name || !studentClass) throw new Error((index + 2) + "행: 학생 이름과 반을 입력해주세요.");
    if (type === "descriptive" && !answer) throw new Error((index + 2) + "행: 답안이 비어 있습니다.");
    return { id: String(index) + "-" + name + "-" + studentClass, name, studentClass, answer };
  });

  const names = students.map((student) => student.name);
  if (new Set(names).size !== names.length) throw new Error("학생 이름이 중복되어 있습니다. 이름을 구분해 주세요.");
  return students;
}

export function matchMapImages(students: StudentInput[], images: File[]): StudentInput[] {
  return students.map((student) => {
    const normalizedStudentName = student.name.normalize("NFC").trim().toLowerCase();
    const matches = images.filter((file) => file.name.normalize("NFC").toLowerCase().includes(normalizedStudentName));
    if (matches.length !== 1) {
      throw new Error(student.name + ": 파일명에 학생 이름이 포함된 이미지가 정확히 1개 필요합니다. 현재 " + matches.length + "개입니다. 한글 파일명 정규화 후에도 일치하는지 확인해주세요.");
    }
    return { ...student, image: matches[0], imageUrl: URL.createObjectURL(matches[0]) };
  });
}

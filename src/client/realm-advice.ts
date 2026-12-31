// What the game says about a map that is too strong. Pure on purpose: test/realm-advice.test.ts loads this file directly.
// Chapter 2 sends a Ngưng Khí character to Thiên Phong Sơn (`sect`), whose monsters are Kết Đan: nothing there has to be fought.

/** Under the gate's name. */
export const gateAdvice = (map: string, need: string) => map === 'sect' ? `Quái: ${need} · gặp người không cần đánh` : `Nên có: ${need}`;
/** Beside the gate's name on the big map. */
export const mapAdvice = (map: string, need: string) => map === 'sect' ? `quái ${need}` : need;
/** Said on arrival to somebody below `need`. `chapter` is the story chapter being worked on, undefined while unknown. */
export function arrivalWarning(map: string, need: string, realm: string, chapter?: number): string {
  if (map === 'sect' && chapter !== undefined && chapter <= 2)
    return `Quái ở đây mạnh, nên có ${need}.\nChương 2 không cần đánh: cứ tới gặp người,\nbái nhập ở Cộng đồng > Tông & bang.`;
  return `Vùng này quá sức: nên có ${need}, bạn đang ở ${realm}`;
}

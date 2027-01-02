// What people say after their greeting, and the scene that opens each main chapter. Pure data and lookups: no DOM, no Phaser.
// Every line carries its own mood, so the portrait changes with the words.

export const MOODS = ['vui', 'gian', 'buon', 'ngacnhien', 'lanh', 'ngodao'] as const;
export type Mood = typeof MOODS[number];
/** `by` names the speaker when it is not the person we talk to: an NPC id, or 'uyen-nhi'. */
export interface Line { mood: Mood; text: string; by?: string }
export interface Scene { giver: string; where: string; lines: Line[] }

/** The mood of the greeting the server sends, then the lines that follow it. */
export const TALKS: Record<string, { mood: Mood; more: Line[] }> = {
  'npc-truong': { mood: 'buon', more: [
    { mood: 'ngacnhien', text: 'Khoan, ánh sáng trên người ngươi… giống hệt ánh sáng trong miếu đêm qua.' },
    { mood: 'vui', text: 'Thôi, lành hay dữ cũng là người thôn này. Đói thì ghé nhà ta, cơm lúc nào cũng còn.' }] },
  'npc-ly': { mood: 'lanh', more: [
    { mood: 'buon', text: 'Đêm qua ta không kịp cứu hai người. Thuốc thì đủ, chỉ là ta đến chậm.' },
    { mood: 'vui', text: 'Ngươi hái Linh Thảo kiểu đó thì hỏng nửa gốc. Lần sau đi cùng, ta chỉ cho cách giữ rễ.' }] },
  'npc-thuong': { mood: 'gian', more: [
    { mood: 'ngacnhien', text: 'Cái búa này nặng bốn mươi cân, ngươi nhấc bằng một tay?' },
    { mood: 'vui', text: 'Được lắm! Thứ gì đã có người làm ra thì ta làm lại được. Mang quặng về đây, ta rèn cho.' }] },
  'npc-vuong': { mood: 'buon', more: [
    { mood: 'ngodao', text: 'Cổ Hoàn không giữ ký ức. Nó giữ những lần ta không chịu buông.' },
    { mood: 'lanh', text: 'Đi đi. Khi nào ngươi nhớ ra tên ta, ta sẽ kể nốt.' }] },
  'npc-laonong': { mood: 'vui', more: [
    { mood: 'buon', text: 'Năm ngoái hạn quá, cả cánh đồng cháy khô. Ta ngồi đây nhìn mà không làm được gì.' },
    { mood: 'ngodao', text: 'Rồi ta hiểu ra: đất nghỉ một mùa, mùa sau lại xanh. Tu hành chắc cũng vậy.' }] },
  'npc-tudo': { mood: 'vui', more: [
    { mood: 'gian', text: 'Kẻ nào nói Đao Môn chỉ biết phá, bảo hắn ra đây nói trước mặt ta!' },
    { mood: 'vui', text: 'Ngươi không lùi? Tốt. Lát nữa xuống bếp, ta chia cho nửa cái đùi gà.' }] },
  'npc-hongdiep': { mood: 'lanh', more: [
    { mood: 'ngacnhien', text: 'Ngươi nhìn theo kịp đường kiếm vừa rồi sao?' },
    { mood: 'ngodao', text: 'Ta từng nghĩ thừa nhận mình sai là thua. Sau này mới biết đó là chiêu khó nhất.' }] },
  'npc-liumi': { mood: 'lanh', more: [
    { mood: 'vui', text: 'Ngươi nghe ra rồi? Hiếm đấy. Đệ tử của ta có người mất ba năm.' },
    { mood: 'buon', text: 'Có những khúc nhạc bị cát vùi cùng người gảy nó. Ta tới đây tìm lại từng nốt.' }] },
  'npc-thanhthuy': { mood: 'vui', more: [
    { mood: 'gian', text: 'Kẻ bày cơ quan dưới thành cổ này thật thiếu đạo đức. Ta suýt mất một chiếc giày.' },
    { mood: 'ngodao', text: 'Quân cờ cũng có lúc muốn tự chọn ô để đứng. Câu này là thật.' }] },
  'npc-thacsam': { mood: 'gian', more: [
    { mood: 'vui', text: 'Ha! Đỡ được một đao của ta mà còn đứng, vậy ở lại uống rượu.' },
    { mood: 'buon', text: 'Tấm bia kia khắc 312 cái tên. Mỗi lần rút lui, ta luôn đi sau cùng.' }] },
  'npc-thienvan': { mood: 'ngodao', more: [
    { mood: 'ngacnhien', text: 'Hồn lực của ngươi có nhịp lạ. Đừng lo, lạ không có nghĩa là xấu.' },
    { mood: 'lanh', text: 'Có điều ta thấy mà chưa nói, vì chưa đủ chứng cứ. Chuyện của ngươi là một.' }] },
  'npc-chudat': { mood: 'lanh', more: [
    { mood: 'ngodao', text: 'Kiếm tốt nhất ta từng rút là thanh kiếm ta đã không rút.' },
    { mood: 'vui', text: 'Có rượu không? Có rượu thì ta dạy ngươi nửa chiêu.' }] },
  'npc-langthienhau': { mood: 'lanh', more: [
    { mood: 'gian', text: 'Lui một bước, sau lưng ngươi còn bao nhiêu người phải lui theo?' },
    { mood: 'vui', text: 'Mắt sáng đấy. Mặc giáp vào, ta cho ngươi đứng cạnh quân kỳ.' }] },
  'npc-dontien': { mood: 'buon', more: [
    { mood: 'gian', text: 'Đừng hỏi ta từ đâu tới. Người hỏi câu đó trước ngươi giờ không hỏi được nữa.' },
    { mood: 'lanh', text: 'Ngươi chưa từng thấy ta ở đây. Nhớ kỹ.' }] },
  'npc-dieutichtuyet': { mood: 'buon', more: [
    { mood: 'ngodao', text: 'Bông tuyết chạm đất không mất đi. Nó thành nước, rồi lại lên trời, như một khúc nhạc quay về nốt đầu.' },
    { mood: 'vui', text: 'Cảm ơn ngươi đã đứng nghe. Ở đây chẳng mấy ai dừng lại.' }] },
  'npc-vuonglam-end': { mood: 'lanh', more: [
    { mood: 'buon', text: 'Mười năm người ta gọi ta là phế hồn. Nghe mãi rồi cũng quen, chỉ là không thích.' },
    { mood: 'ngodao', text: 'Có người từng tin ta trước khi ta làm được gì. Giờ tới lượt ta làm thế với người khác.' }] },
};

/** Each teller recalls one chapter of the shared history, in story.ts order. */
export const SCENES: Scene[] = [
  { giver: 'npc-truong', where: 'Sương Khẩu', lines: [
    { mood: 'buon', text: 'Đêm qua hồn thú tràn xuống. Bọn trẻ trốn dưới gầm giường, mỗi đứa nắm chặt một chiếc giày.' },
    { mood: 'ngacnhien', text: 'Thế mà khi thấy Tần Mặc, con đầu đàn lại quỳ xuống. Mười năm nay ai cũng bảo thằng bé mang phế hồn kia mà!' },
    { by: 'npc-vuong', mood: 'lanh', text: 'Con thú nhận ra một thứ trong người nó. Đẩy lui con quái còn sót bên đường, để bọn trẻ về nhà đã.' }] },
  { giver: 'npc-tudo', where: 'Thiên Phong Sơn', lines: [
    { mood: 'vui', text: 'Muốn bái nhập à? Đợi ta giấu cái tín vật này đi đã.' },
    { by: 'uyen-nhi', mood: 'ngacnhien', text: 'Dấu Thái Hằng! Muội thấy nó ở phiên đấu giá. Người đeo mặt nạ trả bằng bạc quốc khố.' },
    { mood: 'gian', text: 'Hắn còn cướp mất nửa kia rồi thả quái chặn đường về thôn. Dẹp hai con ở Sương Khẩu, ta đi tìm hắn.' }] },
  { giver: 'npc-liumi', where: 'Xích Sa Mạc', lines: [
    { mood: 'lanh', text: 'Áp tai xuống cát đi. Nghe tiếng chuông chứ? Bên dưới là cổ thành Huyết Sa.' },
    { by: 'npc-thanhthuy', mood: 'ngacnhien', text: 'Chữ trên tường thành trùng với tín vật! Thái Hằng Tông từng về đây gia cố phong ấn.' },
    { mood: 'ngodao', text: 'Cuối tàn quyển còn có mấy nốt nhạc. Giúp ta dẹp năm con quái quanh thành để nghe cho rõ.' }] },
  { giver: 'npc-thienvan', where: 'Huyết Nham Hiệp', lines: [
    { mood: 'lanh', text: 'Tin từ Chiêu Kinh viết bằng mực ẩn. Hơ trên lửa Huyết Nham mới đọc được.' },
    { mood: 'ngacnhien', text: 'Tần Mặc mang một tia Nguyên Tâm! Thứ người đời gọi là Không Hồn chỉ là vết khuyết nó để lại.' },
    { by: 'npc-thacsam', mood: 'gian', text: 'Có kẻ muốn đốt luôn lá thư. Chặn ba con quái trong hiệp, ta giữ lấy bếp lửa!' }] },
  { giver: 'npc-hongdiep', where: 'Thiên Phong Sơn', lines: [
    { mood: 'buon', text: 'Con thú này xông vào lửa ở Thiên Công Thành để cứu một đứa bé. Chân nó bỏng cả rồi.' },
    { by: 'uyen-nhi', mood: 'ngacnhien', text: 'Muội vừa truyền hồn lực cho nó. Hai mạch đập cùng nhịp, hồn thú với người vốn cùng một nguồn!' },
    { mood: 'ngodao', text: 'Giúp ta mở đường trong thành, rồi hái sáu cây Linh Thảo nhé. Ta đã hứa sẽ đưa nó về.' }] },
  { giver: 'npc-langthienhau', where: 'Thiên Công Thành', lines: [
    { mood: 'lanh', text: 'Bản dập Bia Lưu Đày ở đây có một nét đục thừa. Kẻ nào đã sửa tên người ra lệnh ở Huyết Sa?' },
    { by: 'npc-chudat', mood: 'gian', text: 'Lạc Kinh Vân. Hai nhà kiếm đao chém nhau từng ấy năm vì một lời vu oan!' },
    { mood: 'buon', text: 'Ta muốn gửi bản dập tới Bắc Cương. Dọn bốn con quái ở đó đi. Muốn lĩnh ấn hộ tống, cần đủ trăm chiến công.' }] },
  { giver: 'npc-tontai', where: 'Vạn Tượng Thành', lines: [
    { mood: 'lanh', text: 'Từ khi Vô Danh Cốt thất lạc, mọi đường chỉ trong trận đều dẫn về một cái họ. Họ Mặc.' },
    { by: 'npc-thanhthuy', mood: 'buon', text: 'Đó là họ thật của ta. Thiên Cơ Lâu là nhánh còn sống của Thái Hằng.' },
    { by: 'npc-liumi', mood: 'ngacnhien', text: 'Đoạn chỉ đứt ghép vừa khuông nhạc! Dẹp năm con quái giữ tàn quyển trong thành rồi đem bản nhạc ra Bắc Cương.' }] },
  { giver: 'npc-dieutichtuyet', where: 'Bắc Cương', lines: [
    { mood: 'ngodao', text: 'Âm Quyển có mười hai bè. Mỗi người chỉ cần giữ nhịp của mình, cả trận sẽ cộng minh.' },
    { mood: 'ngacnhien', text: 'Sao tiếng vọng lại chạy ngược? Có người đang đảo chiều nghi thức!' },
    { by: 'npc-liumi', mood: 'gian', text: 'Vào Diêu Quang Mộng Cảnh, phá sáu nhịp ngược bằng cách hạ sáu con quái. Ta giữ bè đầu cho ngươi.' }] },
  { giver: 'npc-thanhlam', where: 'Diêu Quang Mộng Cảnh', lines: [
    { mood: 'lanh', text: 'Diêu Quang đã tự hóa thành phong ấn. Mỗi đêm ta nghe nàng điểm danh những người còn nhớ tên mình.' },
    { by: 'npc-vuonglam-end', mood: 'buon', text: 'Nếu Hoàn Nguyên thành công, ta còn sống mà chẳng biết mình là ai. Khâu Bá phản Giáo để cứu ta khỏi điều ấy.' },
    { by: 'npc-dieutichtuyet', mood: 'ngodao', text: 'Mười hai người có thể cùng gánh thay nàng. Hạ năm con quái ở Thái Hằng Di Chỉ để lấy lại trận đồ cũ.' }] },
  { giver: 'npc-vuonglam-end', where: 'Vực Khởi Nguyên', lines: [
    { mood: 'ngacnhien', text: 'Khi bè thứ mười hai cất lên, ta thấy mặt Vô Tướng. Hắn cũng từng sợ bị quên đi như ta.' },
    { by: 'uyen-nhi', mood: 'ngodao', text: 'Mỗi dòng truyền thừa giữ một phần phong ấn. Sau này ai mỏi tay thì gọi người kế tiếp. Đó là Tân Ước.' },
    { mood: 'vui', text: 'Cùng ta dẹp sáu tàn hồn cuối trong Vực để trận đứng vững. Rồi về Sương Khẩu nhé. Ta nhớ mùi cơm cháy quá.' }] },
];

const LESSONS: Line[][] = [
  [
    { mood: 'vui', text: 'Đường về thôn đã thông rồi à? Giỏi! Ta cũng nhặt được một chiếc lông mắc trong khe tín vật.' },
    { mood: 'lanh', text: 'Lông Phong Điêu. Luyện cho vững ở Sương Khẩu rồi rủ đồng môn cùng săn. Hồn hoàn đầu tiên sẽ giúp ngươi vượt thiên kiếp.' },
  ],
  [
    { mood: 'ngacnhien', text: 'Từ lúc ngươi ngưng hồn, chiếc lông này cứ chĩa ngược gió. Trên đầu cánh còn dính phấn Huyễn Điệp!' },
    { mood: 'ngodao', text: 'Tập né đòn với khôi lỗi giữ núi trước đã. Khi săn bướm, nhớ nhìn bóng nó dưới đất. Phấn hoa lừa được mắt người.' },
  ],
  [
    { mood: 'buon', text: 'Đêm qua ta rũ phấn khỏi tín vật. Có tiếng chuông vọng ra, xa lắm, nghe như có người gọi dưới lòng đất.' },
    { mood: 'lanh', text: 'Kiếm hồn hoàn thứ ba rồi độ kiếp. Khi đã Thông Mạch, ngươi hãy mang tín vật tới hỏi Tịch Dao về tiếng chuông ấy.' },
  ],
];

export const sceneOf = (chapter: number): Scene | undefined => SCENES[chapter - 1];

/** The lines of one conversation: the greeting first, then the chapter's scene if this person tells it, otherwise their own words. */
export function linesFor(npcId: string, greeting: string, chapter: number, lessonRank?: number): Line[] {
  const talk = Object.hasOwn(TALKS, npcId) ? TALKS[npcId] : undefined, scene = sceneOf(chapter);
  const first: Line = { mood: talk?.mood ?? 'lanh', text: greeting };
  if (npcId === 'npc-tudo' && lessonRank !== undefined && LESSONS[lessonRank]) return [first, ...LESSONS[lessonRank]];
  return scene?.giver === npcId ? [first, ...scene.lines] : [first, ...(talk?.more ?? [])];
}

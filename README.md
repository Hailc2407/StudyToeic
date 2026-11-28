# StudyToeic: English Room

Phòng học tiếng Anh (TOEIC và Grammar) chạy trên GitHub Pages:
**https://hailc2407.github.io/StudyToeic/**

Lối vào khác: phím tắt **Ctrl + Shift + L** trên https://hailc2407.github.io/, hoặc link cũ
https://hailc2407.github.io/study/ (tự chuyển hướng sang đây, giữ cả phần `#…`).

## Cấu trúc

```
index.html, study.js, study.css   ứng dụng (không cần build)
vault.js                          đọc và giải mã vault/ trong trình duyệt
vault/                            bài học, ảnh, audio đã mã hoá AES-GCM (tên file không lộ nội dung)
assets/img/favicon.svg            biểu tượng trang
tools/vault.mjs                   mã hoá một thư mục nguồn vào vault/
tools/unvault.mjs                 giải mã vault/ ra thư mục nguồn
tu/                               trang Từ vựng TOEIC theo chủ đề (công khai, không mã hoá)
tools/vocab/                      script tạo tu/data/words.json từ các khối "vocab" của bài học
.claude/skills/english-room/      skill Claude Code: lên kế hoạch, soạn, test, phát hành bài học
```

Mật khẩu vault là `english`; `study.js` tự mở khoá nên người học không phải nhập.

## Từ vựng TOEIC theo chủ đề (`tu/`)

**https://hailc2407.github.io/StudyToeic/tu/** (nút 📒 trên thanh trên cùng của English Room)

Học kiểu flashcard và ôn ngắt quãng, theo mẫu trang từ vựng của Deutsch Room:

- 354 từ lấy từ các khối `vocab` của 18 bài (TOEIC l01–l07, Grammar g01–g11). Từ trùng giữa các bài
  được gộp làm một và giữ mọi câu ví dụ. Chỉ lấy phần chữ; ảnh của sách vẫn nằm trong vault.
- 20 chủ đề, chia hai nhóm. **Chủ đề TOEIC**: văn phòng, nhân sự, kinh doanh, tài chính, mua sắm, kho vận,
  nhà hàng – khách sạn, du lịch, giao thông, y tế, nhà ở, sự kiện, chăm sóc khách hàng, tin tức.
  **Theo chức năng**: tính từ và trạng từ Part 5–6, thời gian và từ nối, động từ, cụm động từ,
  cảm xúc -ed/-ing, tính cách. Mỗi chủ đề chia thành các bài tối đa 8 từ.
- Mỗi bài gồm thẻ từ (IPA, nghĩa, từ đồng nghĩa ≈ để luyện paraphrase, câu ví dụ, giọng US/UK), sau đó là
  bài tập: chọn nghĩa, nghe rồi chọn từ, ghép cặp, điền từ vào câu kiểu Part 5, chọn từ tiếng Anh, gõ từ.
- Ôn ngắt quãng 5 cấp: 10 phút → 1 → 3 → 7 → 15 ngày, rồi 30 ngày. Trả lời sai thì lùi 2 cấp.
  Có sổ tay (từ theo cấp, từ khó, từ đánh dấu ★), tìm kiếm (lọc theo Part 1–7 hoặc Grammar),
  sao lưu/khôi phục tiến độ. Tiến độ lưu trong `localStorage` (khoá `toeic.tu.*`).
- Đồng bộ giữa các thiết bị (Cài đặt → ☁️): dán một GitHub token chỉ có quyền `gist`, tiến độ được lưu trong
  một gist bí mật `english-room-sync.json` của chính người học (`tu/sync.js`). Mỗi người một gist riêng.
  Hai máy cùng sửa thì tự gộp. Giọng đọc, tốc độ và sáng/tối để riêng từng máy.

Người cùng làm và AI trợ lý: đọc [AGENTS.md](AGENTS.md) trước khi sửa.

Cập nhật từ vựng sau khi thêm bài mới, hoặc đổi chủ đề của một từ:

```bash
VAULT_PASSWORD=english node tools/unvault.mjs vault /tmp/vsrc
node tools/vocab/extract.mjs /tmp/vsrc      # → tools/vocab/source.json
# sửa tools/vocab/topics.json: mỗi từ phải nằm trong đúng một chủ đề ("từ|emoji")
node tools/vocab/build.mjs                  # → tu/data/words.json (báo lỗi nếu thiếu hoặc thừa từ)
```

Muốn thêm từ không có trong bài học thì ghi vào `tools/vocab/extra.json`. File này dùng cùng định dạng
với `source.json`, đặt `"lesson": "extra"`, và `extract.mjs` không ghi đè nó. Sau đó xếp chủ đề cho từ
trong `topics.json` rồi chạy lại `build.mjs`. Ví dụ một mục:
`{"lesson":"extra","lessonTitle":"Bổ sung","block":"","word":"agenda","ipa":"/əˈdʒendə/","pos":"n.","vi":"chương trình họp","ex":"Please send me the <b>agenda</b>.","say":""}`

## Soạn hoặc sửa bài

```bash
VAULT_PASSWORD=english node tools/unvault.mjs vault /tmp/vsrc   # lấy toàn bộ nguồn đã build
# … thêm/sửa lessons/<id>.json, img/<id>/ … (xem .claude/skills/english-room/)
VAULT_PASSWORD=english node tools/vault.mjs /tmp/vsrc vault     # mã hoá lại (nguồn phải đủ mọi bài)
```

Sách và audio gốc nằm trong repo riêng tư `Hailc2407/toeic-materials`.

## Chạy thử ở máy

```bash
mkdir -p /tmp/serve && ln -sfn "$PWD" /tmp/serve/StudyToeic
cd /tmp/serve && python3 -m http.server 8765    # rồi mở http://localhost:8765/StudyToeic/
```

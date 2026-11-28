# Hướng dẫn cho AI (và người) làm việc trong repo StudyToeic

Đọc hết file này trước khi sửa bất cứ thứ gì. Repo là **công khai**, chạy trên GitHub Pages:
https://hailc2407.github.io/StudyToeic/ . Người học và chủ repo nói tiếng Việt, hãy trả lời và viết giao diện bằng tiếng Việt.

## 1. Repo có gì

| Đường dẫn | Là gì |
|---|---|
| `index.html`, `study.js`, `study.css`, `vault.js` | **English Room**: các bài học TOEIC và Grammar. Nội dung bài nằm trong `vault/` (đã mã hoá). |
| `vault/` | Bài học, ảnh và audio mã hoá AES-GCM. Mật khẩu `english` là công khai (xem README). **Đừng sửa tay**, file toàn tên băm. |
| `tools/vault.mjs`, `tools/unvault.mjs` | Mã hoá / giải mã `vault/`. |
| `.claude/skills/english-room/` | Skill soạn bài học mới. Làm theo skill đó nếu việc là thêm hoặc sửa **bài học**. |
| `tu/` | **Trang Từ vựng TOEIC** (`/StudyToeic/tu/`): thẻ từ, bài tập, ôn ngắt quãng, sổ tay, tìm kiếm, đồng bộ. Công khai, không mã hoá. |
| `tu/data/words.json` | Dữ liệu từ vựng của trang `tu/`. **File được sinh ra, không sửa tay.** |
| `tools/vocab/` | Công cụ sinh `words.json` (mục 3). |

Không có bước build, không có npm. JavaScript thuần chạy thẳng trên trình duyệt. Cần Node 18+ chỉ để chạy các script trong `tools/`.

## 2. Chạy thử ở máy

```bash
mkdir -p /tmp/serve && ln -sfn "$PWD" /tmp/serve/StudyToeic
cd /tmp/serve && python3 -m http.server 8765
# mở http://localhost:8765/StudyToeic/tu/
```

Phải mở qua `http://localhost`, không mở file trực tiếp bằng `file://` (trang cần `fetch`).

Nếu clone nặng (thư mục `vault/` khoảng 290 MB) và bạn chỉ sửa trang `tu/`, có thể bỏ qua vault:

```bash
git clone --filter=blob:none --no-checkout https://github.com/Hailc2407/StudyToeic.git
cd StudyToeic && git sparse-checkout init --no-cone
printf '/*\n!/vault/\n' > .git/info/sparse-checkout && git checkout main
```

## 3. Thêm hoặc đổi từ vựng (việc hay làm nhất)

Luồng dữ liệu: `source.json` (trích từ bài học) + `extra.json` (từ thêm tay) + `topics.json` (xếp chủ đề) → `build.mjs` → `tu/data/words.json`.

**Thêm từ mới:**
1. Thêm một mục vào `tools/vocab/extra.json` (mảng JSON), ví dụ:
   ```json
   {"lesson":"extra","lessonTitle":"Bổ sung","block":"","word":"agenda","ipa":"/əˈdʒendə/","pos":"n.","vi":"chương trình họp","ex":"Please send me the <b>agenda</b>.","say":""}
   ```
   - `ex` là **một** câu ví dụ, bọc từ khoá trong `<b>…</b>` (bài điền từ kiểu Part 5 cần thẻ này). Không dùng thẻ HTML nào khác.
   - `pos` có dạng `n.`, `v.`, `adj.`, `adv.`, `phr. v.`… Có thể viết `n. = store` để ghi từ đồng nghĩa (hiện thành "≈ store").
   - `say` để trống thì máy tự đọc theo `word`. Chỉ điền khi cần đọc khác (ví dụ danh từ và động từ cùng chữ).
2. Thêm từ đó vào **đúng một** chủ đề trong `tools/vocab/topics.json`, dạng `"agenda|📋"` (từ, dấu `|`, emoji).
3. Chạy `node tools/vocab/build.mjs`. Lệnh này **báo lỗi và dừng** nếu có từ chưa có chủ đề, từ nằm ở hai chủ đề, hoặc chủ đề nhắc tới từ không tồn tại. Sửa cho hết lỗi.
4. Commit cả `extra.json`, `topics.json` và `tu/data/words.json` trong cùng một PR.

**Các việc khác:**
- Đổi chủ đề của một từ: sửa `topics.json` rồi chạy lại `build.mjs`.
- Chủ đề tự chia thành bài tối đa 8 từ, không cần chia tay.
- Chấp nhận cách viết khác khi gõ (Anh/Mỹ): thêm vào mục `alt` trong `topics.json`.
- Từ trùng giữa các bài thì gộp bằng mục `merge`.
- Từ lấy từ bài học mới: `VAULT_PASSWORD=english node tools/unvault.mjs vault /tmp/vsrc`, rồi `node tools/vocab/extract.mjs /tmp/vsrc`. Lệnh này ghi đè `source.json`, nhưng không đụng `extra.json`.

**Bản quyền:** từ, nghĩa và câu ví dụ do chủ repo soạn thì dùng được. **Không đưa ảnh hay nội dung chép nguyên từ sách Collins / Murphy hay audio sách vào chỗ công khai.** Trang `tu/` chỉ chứa chữ, hãy giữ như vậy.

## 4. Sửa giao diện hoặc logic trang `tu/`

- Các file: `tu/index.html`, `tu/app.js` (toàn bộ trang), `tu/core.js` (hàm phụ, lưu trữ, giọng đọc), `tu/sync.js` (đồng bộ), `tu/tu.css`.
- Sau khi sửa `app.js`, `core.js`, `sync.js` hoặc `tu.css`, **tăng số `?v=` tương ứng trong `tu/index.html`**, nếu không người học vẫn thấy bản cache cũ.
- `tu/index.html` có Content-Security-Policy chặt: chỉ cho `script-src 'self'`, không script inline, không thư viện từ CDN. Nếu thêm gọi mạng tới nơi khác thì phải sửa `connect-src` và nói rõ lý do trong PR.
- Tiến độ học lưu trong `localStorage` với tiền tố `toeic.` (ví dụ `toeic.tu.prog`, `toeic.tu.done`, `toeic.tu.log`, `toeic.tu.set`). Khi đổi cấu trúc dữ liệu tiến độ, phải giữ tương thích với tiến độ đã có của người học và với luật gộp trong `sync.js` (mục 5).
- Kiểm tra cú pháp: `node --check tu/app.js` (và các file `.js` khác).
- Kiểm thử bằng trình duyệt: dùng Playwright với Chrome đã cài (`chromium.launch(channel="chrome")`). Học thử một bài, ôn thử, mở sổ tay, tìm kiếm và cài đặt, và chắc chắn console không có lỗi. Chụp màn hình cả khổ máy tính (1280) và điện thoại (390).

## 5. ☁️ Đồng bộ giữa các thiết bị (mỗi người dùng tài khoản GitHub của chính mình)

Cách hoạt động: người học dán một **GitHub token chỉ có quyền `gist`** vào Cài đặt. Tiến độ được lưu trong một **gist bí mật (secret gist) của chính tài khoản GitHub đó**, tên file `english-room-sync.json`. Mỗi thiết bị kết nối cùng token sẽ dùng chung tiến độ. Mã nguồn: `tu/sync.js`.

Hệ quả quan trọng:
- **Mỗi người một gist riêng.** Bạn của chủ repo đăng nhập GitHub bằng tài khoản của bạn ấy, tạo token ở tài khoản đó, thì tiến độ nằm trong gist của bạn ấy. Hoàn toàn tách khỏi tiến độ của chủ repo. Không ai thấy hay ghi đè dữ liệu của ai.
- **Việc commit vào repo và việc đồng bộ không liên quan nhau.** Quyền ghi vào repo không cho ai truy cập gist của người khác, và ngược lại.
- Chỉ đồng bộ các khoá `toeic.*` trừ giọng đọc, tốc độ đọc và US/UK (để riêng từng máy). Muốn thêm một khoá cần đồng bộ thì xem `isSynced` và `SKIP` trong `sync.js`. Nếu khoá có dạng đối tượng nhiều mục thì thêm luật gộp vào `RULES`, nếu không máy nào đồng bộ sau sẽ ghi đè máy kia.

**Hướng dẫn người dùng (bạn của chủ repo) bật đồng bộ, làm trên chính trang web:**
1. Đăng nhập GitHub bằng tài khoản của mình, mở trang `https://hailc2407.github.io/StudyToeic/tu/#/settings` (hoặc bản chạy local).
2. Ở khung "☁️ Đồng bộ giữa các thiết bị", bấm "Tạo mã GitHub ↗". Trang GitHub mở sẵn với quyền `gist`.
3. Chỉ tích quyền **gist**, chọn thời hạn (ví dụ 1 năm), bấm Generate token, chép mã (bắt đầu bằng `ghp_`).
4. Dán mã vào ô trên trang và bấm Kết nối. Thấy "✓ Đã đồng bộ lúc …" là xong.
5. Trên mỗi thiết bị khác (điện thoại, máy khác), lặp lại bước 4 với **cùng một mã** (có thể dùng lại mã đó).
6. Muốn dừng: nút "Ngắt kết nối trên máy này". Tiến độ vẫn giữ ở máy và trong gist. Muốn xoá hẳn thì xoá gist `english-room-sync.json` trong https://gist.github.com và xoá token ở GitHub → Settings → Developer settings.

**Quy tắc bắt buộc với AI về token:**
- **Không bao giờ** yêu cầu người dùng gửi token cho bạn, và không đọc, ghi, in hay commit token. Token do chính người dùng dán vào trang web trên máy của họ.
- Không đưa token vào code, file cấu hình, PR, issue hay tin nhắn commit. Repo là công khai.
- Khi test đồng bộ, dùng **GitHub API giả** (chặn mạng bằng `page.route("https://api.github.com/**", …)` trong Playwright) và token giả dạng `ghp_` cộng 36 ký tự. Không dùng token thật để test.
- Nếu người dùng dán token thật vào cuộc trò chuyện, nhắc họ **xoá và tạo lại token ngay** ở GitHub → Settings → Developer settings → Tokens.

## 6. Quy trình làm việc với git

- **Không push thẳng vào `main`.** Tạo nhánh (`git checkout -b ten-viec-lam`), commit, push nhánh rồi mở Pull Request. Merge kiểu squash.
- Mỗi PR một việc. Mô tả PR bằng tiếng Việt: đổi gì, vì sao, đã test thế nào.
- Trước khi mở PR: `node --check` các file JS đã sửa, nếu đụng từ vựng thì chạy `node tools/vocab/build.mjs` thành công, và nhớ tăng `?v=`.
- Không commit: token, mật khẩu, file `.env`, `.DS_Store`, ảnh hay audio chép từ sách.
- Sau khi merge, GitHub Pages cần khoảng 1 phút để cập nhật. Kiểm tra lại trang thật.
- **Hỏi người dùng trước khi** làm việc khó hoàn tác hoặc có thể bị người khác thấy: push, merge, xoá nhánh, force-push, đổi `vault/`.

## 7. Sửa bài học trong English Room (không phải trang `tu/`)

`vault/` là một khối: lệnh `tools/vault.mjs` **xoá các file mã hoá của bài không có trong thư mục nguồn**. Vì vậy phải `unvault` đủ mọi bài ra một thư mục, sửa, rồi `vault` lại cả thư mục đó. Làm theo `.claude/skills/english-room/SKILL.md`, đừng tự đoán.

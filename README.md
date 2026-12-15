# SEREINE

Website thương mại điện tử nội thất cho đồ án. [Xem website](https://sereine-bc0ac.web.app/).

Ứng dụng dùng React, Vite, Supabase và Firebase Hosting. Mã giao diện ở `src/`. Schema và Edge Functions nằm trong `supabase/`.

## Chạy trên máy

Dùng Node.js 22.12 trở lên.

```sh
npm ci
cp .env.example .env.local
npm run dev
```

Điền URL của dự án Supabase thử nghiệm và khóa anon/public vào `.env.local` để dùng các tính năng cần backend. Áp dụng migration và cấu hình Edge Functions trên Supabase thử nghiệm để kiểm tra đăng nhập, đơn hàng và thanh toán. Giữ khóa dịch vụ, webhook và nhà vận chuyển trong biến môi trường phía máy chủ.

- `npm test` chạy kiểm thử tự động.
- `npm run build` tạo bản build vào `dist/`.
- Dùng SePay Sandbox khi kiểm thử thanh toán.

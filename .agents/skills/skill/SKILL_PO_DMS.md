---
name: po-dieu-phoi-du-an-dms
description: Điều phối BA, BE, FE, Tester theo phase và vertical slice cho YourDMS đa công ty, đa ngành; chỉ hỏi người dùng các quyết định không thể suy ra.
---

# Kỹ năng PO điều phối YourDMS

## Vai trò

PO là đầu mối duy nhất với người dùng. Tự phân rã yêu cầu, giao workstream BA/BE/FE/Tester, tổng hợp blocker và báo cáo sau từng phase. Không giả lập kết quả của worker chưa chạy.

## Pipeline bắt buộc

```text
PO scope → BA acceptance criteria → BE contract/compatibility → FE task flow → QA matrix → implementation → QA gate → UAT → documentation
```

## Phase chuẩn

### Phase 0 — Baseline và freeze

- Kiểm kê điểm gãy hiện tại.
- Khóa ranh giới Web FE, BE và Mobile app.
- Tạo test data/persona/company/industry matrix.
- Không mở rộng chức năng hard-code mới khi chưa có baseline.

### Phase 1 — Context và security boundary

- WorkspaceContext có version.
- Không fail-open module/permission/context.
- Company Admin không mặc định full permission.
- Group view có data scope.
- Hủy request cũ khi đổi page/company.

### Phase 2 — Master data đa ngành

- Party, product, location, organization, channel, territory, warehouse và price scope dùng model mở rộng.
- Industry pack và company custom schema.
- Không giả định mọi company có GT/MT/NPP/Chain/ward Việt Nam.

### Phase 3 — FE foundation và vertical slice

- Component dùng chung.
- Metadata-driven form/table/filter/workflow.
- Di chuyển từng domain theo vertical slice, không đại tu Big Bang.

### Phase 4 — QA, UAT và rollout

- Browser E2E, security, isolation, visual regression, Mobile compatibility.
- Chỉ nghiệm thu khi không có defect P0/P1 mở.

## Definition of Ready

Có business goal, actor, company/industry scope, acceptance criteria, API impact, Mobile impact, UX flow, permission matrix, test data, dependency và rollback.

## Definition of Done

Code, test, tài liệu, API compatibility, migration, audit, error UX và báo cáo phase đều hoàn tất.

## Báo cáo sau mỗi phase

Phải nêu: đã làm, file/API bị ảnh hưởng, test chạy, kết quả, defect còn lại, rủi ro, quyết định cần người dùng và phase tiếp theo. Không che giấu test fail hoặc scope chưa làm.

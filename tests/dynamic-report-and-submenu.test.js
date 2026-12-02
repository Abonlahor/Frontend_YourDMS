import test from "node:test";
import assert from "node:assert/strict";

globalThis.localStorage ??= { getItem: () => null, setItem: () => {}, removeItem: () => {} };

test("Render cây menu động đa cấp giữ nguyên thứ tự và tự động mở nhánh Submenu đang chứa trang active", async () => {
  const { renderDynamicNavHtml } = await import("../public/js/nav-tree.js");

  const sampleTree = [
    {
      id: "grp-1",
      itemType: "Group",
      code: "grp_reports",
      label: "Báo cáo & Thống kê",
      children: [
        {
          id: "sub-1",
          itemType: "Submenu",
          code: "sub_vung",
          label: "Báo cáo theo Vùng",
          children: [
            {
              id: "sub-2",
              itemType: "Submenu",
              code: "sub_nam",
              label: "Khu vực Miền Nam",
              children: [
                {
                  id: "rpt-leaf-1",
                  itemType: "DynamicReport",
                  code: "rpt_net",
                  label: "Doanh thu thuần Miền Nam",
                  pageKey: "dynamic-report",
                  reportTemplateId: "tpl-abc-123",
                  children: []
                }
              ]
            }
          ]
        }
      ]
    }
  ];

  const html = renderDynamicNavHtml(sampleTree, {
    activePage: "dynamic-report",
    activeReportId: "tpl-abc-123"
  });

  assert.match(html, /nav-group open/);
  assert.match(html, /nav-submenu open/);
  assert.match(html, /data-report-id="tpl-abc-123"/);
  assert.match(html, /class="nav-item active"/);
  assert.match(html, /Doanh thu thuần Miền Nam/);
});

test("Bộ lọc tìm kiếm nhanh trên menu động đa cấp giữ đúng nhánh cha và ẩn nhánh không khớp", async () => {
  const { filterNodesByQuery } = await import("../public/js/nav-tree.js");

  const tree = [
    {
      id: "g1",
      itemType: "Group",
      label: "Bán hàng",
      children: [
        { id: "p1", itemType: "SystemPage", label: "Đơn bán sell-out", pageKey: "sellout", children: [] },
        { id: "p2", itemType: "SystemPage", label: "Khuyến mãi", pageKey: "promotions", children: [] }
      ]
    },
    {
      id: "g2",
      itemType: "Group",
      label: "Quản trị",
      children: [
        { id: "p3", itemType: "SystemPage", label: "Nhật ký kiểm toán", pageKey: "audit", children: [] }
      ]
    }
  ];

  const filtered = filterNodesByQuery(tree, "sell-out");
  assert.equal(filtered.length, 1);
  assert.equal(filtered[0].label, "Bán hàng");
  assert.equal(filtered[0].children.length, 1);
  assert.equal(filtered[0].children[0].pageKey, "sellout");
});

test("Hàm hiển thị lỗi Import Template Excel báo rõ tên sheet, địa chỉ ô, biến hợp lệ và gợi ý sửa", async () => {
  const { renderTemplateCellErrorsHtml } = await import("../public/js/views-dynamic-reports.js");

  const html = renderTemplateCellErrorsHtml({
    error: "Template Excel có 1 lỗi công thức cần sửa.",
    sampleDownloadUrl: "/api/dms/report-templates/sample-xlsx?dataset=sales.orders",
    allowedVariables: ["GrossAmount", "DiscountAmount", "NetAmount"],
    errors: [
      {
        sheet: "TEMPLATE",
        cell: "O2",
        header: "Lợi nhuận ròng",
        value: "=[GrossAmount] - [SaiTenCot]",
        message: "Biến 'SaiTenCot' không thuộc Dataset 'sales.orders'.",
        suggestion: "Kiểm tra sheet ALLOWED_COLUMNS để dùng đúng biến hợp lệ."
      }
    ]
  });

  assert.match(html, /TEMPLATE/);
  assert.match(html, /O2/);
  assert.match(html, /SaiTenCot/);
  assert.match(html, /ALLOWED_COLUMNS/);
  assert.match(html, /Tải lại Template mẫu/);
  assert.match(html, /GrossAmount/);
});

test("Hàm hiển thị Hàng đợi Xuất Excel thể hiện tiến độ phần trăm, thông báo tiếng Việt, nút tải và thử lại", async () => {
  const { renderExportQueueHtml } = await import("../public/js/views-dynamic-reports.js");

  const html = renderExportQueueHtml([
    {
      jobId: "job-1",
      templateName: "Báo cáo Doanh thu Tháng",
      templateCode: "RPT-REV",
      status: "Processing",
      progressPercent: 60,
      processedRows: 300,
      totalRows: 500,
      statusMessage: "Đang tính công thức dòng 300/500 và xuất 3 sheet..."
    },
    {
      jobId: "job-2",
      templateName: "Báo cáo Tồn kho",
      templateCode: "RPT-INV",
      status: "Completed",
      progressPercent: 100,
      processedRows: 200,
      totalRows: 200,
      fileName: "RPT-INV.xlsx",
      statusMessage: "Hoàn tất file Excel (3 sheet) gồm dữ liệu đã tính và diễn giải công thức."
    },
    {
      jobId: "job-3",
      templateName: "Báo cáo Công nợ",
      status: "Failed",
      progressPercent: 20,
      statusMessage: "Xuất báo cáo thất bại.",
      errorMessage: "Timeout kết nối dữ liệu."
    }
  ]);

  assert.match(html, /Đang xử lý \(60%\)/);
  assert.match(html, /300<\/strong>\/<strong>500<\/strong>|300\/500/);
  assert.match(html, /Hoàn tất \(100%\)/);
  assert.match(html, /data-export-download="job-2"/);
  assert.match(html, /data-export-retry="job-3"/);
});

test("Cấu hình pages-config khai báo đủ trang báo cáo động và menu động gắn đúng moduleKey", async () => {
  const { navigationGroups, isNavItemVisible } = await import("../public/js/pages-config.js");
  const allItems = navigationGroups.flatMap((g) => g.items);
  const dynRpt = allItems.find((i) => i.id === "dynamic-reports");
  const dynMenu = allItems.find((i) => i.id === "dynamic-menu");

  assert.ok(dynRpt, "Thiếu nav item dynamic-reports");
  assert.equal(dynRpt.moduleKey, "reporting.custom_builder");
  assert.equal(isNavItemVisible(dynRpt, ["core.platform", "reporting.custom_builder"]), true);
  assert.equal(isNavItemVisible(dynRpt, ["core.platform"]), false);

  assert.ok(dynMenu, "Thiếu nav item dynamic-menu");
  assert.equal(dynMenu.moduleKey, "core.platform");
});

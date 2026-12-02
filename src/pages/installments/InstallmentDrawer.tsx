import { CalendarOutlined } from '@ant-design/icons';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  App, Button, Card, DatePicker, Descriptions, Drawer, Empty, Flex, Form, Input, InputNumber, Popover, Progress, Select, Space, Table, Tag, Typography,
} from 'antd';
import dayjs, { type Dayjs } from 'dayjs';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { api, errorMessage } from '../../lib/api';
import { useAuth } from '../../lib/auth';
import { fmtDate, fmtMoney } from '../../lib/format';

interface Installment { id: number; seq: number; dueAt: string; amount: string; paidAmount: string; paidAt: string | null; note: string | null }
interface PlanDetail {
  total: string; downPayment: string; installmentCount: number; installmentAmount: string; startsAt: string;
  installments: Installment[];
  count: number; paid: number; remaining: string; dueNow: string;
  next: { seq: number; dueAt: string; amount: string } | null;
  device: {
    id: number; legacyDeviceId: string | null; modelName: string; paymentTerms: string | null;
    customer: { id: number; name: string; phone: string };
    activities: { id: number; occurredAt: string; amount: string | null; text: string; staffName: string | null; isLegacy: boolean }[];
  };
}

/** Invalidates everything that shows installment numbers after a change. */
export function useInstallmentsRefresh() {
  const qc = useQueryClient();
  return (deviceId: number, customerId?: number) => {
    qc.invalidateQueries({ queryKey: ['installments'] });
    qc.invalidateQueries({ queryKey: ['installment', deviceId] });
    if (customerId) {
      qc.invalidateQueries({ queryKey: ['customer', customerId] });
      qc.invalidateQueries({ queryKey: ['customer-activities', customerId] });
    }
  };
}

function statusTag(i: Installment) {
  const left = Number(i.amount) - Number(i.paidAmount);
  if (left <= 0) return <Tag color="green">مدفوع {i.paidAt && fmtDate(i.paidAt)}</Tag>;
  const late = dayjs().startOf('day').diff(dayjs(i.dueAt), 'day');
  const partial = Number(i.paidAmount) > 0 ? ` (فاضل ${fmtMoney(left)})` : '';
  if (late > 0) return <Tag color="red">متأخر {late < 60 ? `${late} يوم` : `${Math.round(late / 30.4)} شهر`}{partial}</Tag>;
  return <Tag color={late === 0 ? 'orange' : 'default'}>{late === 0 ? 'مستحق النهارده' : 'لسه'}{partial}</Tag>;
}

function Reschedule({ item, onDone }: { item: Installment; onDone: () => void }) {
  const { message } = App.useApp();
  const [open, setOpen] = useState(false);
  const [form] = Form.useForm<{ dueAt: Dayjs; note?: string }>();
  const save = useMutation({
    mutationFn: async (v: { dueAt: Dayjs; note?: string }) =>
      api.patch(`/installments/items/${item.id}`, { dueAt: v.dueAt.format('YYYY-MM-DD'), note: v.note?.trim() || undefined }),
    onSuccess: () => { message.success(`اتأجل القسط ${item.seq}`); setOpen(false); onDone(); },
    onError: (e) => message.error(errorMessage(e)),
  });
  return (
    <Popover
      open={open}
      onOpenChange={setOpen}
      trigger="click"
      title={`تأجيل القسط ${item.seq}`}
      content={(
        <Form form={form} layout="vertical" initialValues={{ dueAt: dayjs(item.dueAt).add(1, 'month') }} onFinish={(v) => save.mutate(v)} style={{ width: 240 }}>
          <Form.Item name="dueAt" label="الميعاد الجديد" rules={[{ required: true }]}><DatePicker style={{ width: '100%' }} /></Form.Item>
          <Form.Item name="note" label="السبب"><Input placeholder="مثلاً: العميل طلب مهلة" /></Form.Item>
          <Button type="primary" htmlType="submit" block loading={save.isPending}>حفظ</Button>
        </Form>
      )}
    >
      <Button size="small" type="link" icon={<CalendarOutlined />}>تأجيل</Button>
    </Popover>
  );
}

/** One device's installments: the schedule, collecting a payment and moving a due date. */
export function InstallmentDrawer({ deviceId, onClose }: { deviceId: number | null; onClose: () => void }) {
  const { can } = useAuth();
  const { message } = App.useApp();
  const refresh = useInstallmentsRefresh();
  const [form] = Form.useForm<{ amount: number; technicianId?: number; paidAt: Dayjs; note?: string }>();

  const { data: p, isLoading } = useQuery({
    queryKey: ['installment', deviceId],
    queryFn: async () => (await api.get<PlanDetail>(`/installments/${deviceId}`)).data,
    enabled: !!deviceId,
  });
  const { data: techs } = useQuery({
    queryKey: ['custody-cash'],
    queryFn: async () => (await api.get<{ technicianId: number; name: string; code: string; isActive: boolean }[]>('/custody/cash')).data,
    enabled: !!deviceId && can('custody.read'),
    staleTime: 5 * 60_000,
  });

  const collect = useMutation({
    mutationFn: async (v: { amount: number; technicianId?: number; paidAt: Dayjs; note?: string }) =>
      (await api.post<{ seqs: number[]; remaining: string }>(`/installments/${deviceId}/collect`, {
        amount: v.amount,
        technicianId: v.technicianId || undefined,
        paidAt: v.paidAt.isSame(dayjs(), 'day') ? undefined : v.paidAt.hour(12).toISOString(),
        note: v.note?.trim() || undefined,
      })).data,
    onSuccess: (r) => {
      message.success(`اتسجل التحصيل (قسط ${r.seqs.join('، ')}) — المتبقي ${fmtMoney(r.remaining)}`);
      form.resetFields();
      refresh(deviceId!, p?.device.customer.id);
    },
    onError: (e) => message.error(errorMessage(e)),
  });

  const remaining = Number(p?.remaining ?? 0);
  return (
    <Drawer
      open={!!deviceId}
      onClose={onClose}
      width={720}
      title={p && (
        <Space wrap>
          <Link to={`/customers/${p.device.customer.id}`}>{p.device.customer.name}</Link>
          {p.device.legacyDeviceId && <Tag>كارت {p.device.legacyDeviceId}</Tag>}
        </Space>
      )}
      loading={isLoading}
      destroyOnHidden
    >
      {p && (
        <Flex vertical gap={16}>
          <Descriptions
            size="small"
            bordered
            column={{ xs: 1, sm: 3 }}
            items={[
              { label: 'الإجمالي', children: fmtMoney(p.total) },
              { label: 'المقدم', children: fmtMoney(p.downPayment) },
              { label: 'الأقساط', children: `${p.installmentCount} × ${fmtMoney(p.installmentAmount)}` },
              { label: 'المستحق دلوقتي', children: <b style={{ color: Number(p.dueNow) > 0 ? 'var(--c-danger)' : undefined }}>{fmtMoney(p.dueNow)}</b> },
              { label: 'المتبقي', children: <b>{fmtMoney(p.remaining)}</b> },
              {
                label: 'المدفوع',
                children: <Progress percent={Math.round((p.paid / Math.max(p.count, 1)) * 100)} size="small" format={() => `${p.paid}/${p.count}`} />,
              },
            ]}
          />

          {remaining > 0 && can('payment.verify') && (
            <Card size="small" title="تسجيل تحصيل">
              <Form
                form={form}
                layout="vertical"
                initialValues={{ amount: Number(p.dueNow) || Number(p.next?.amount ?? 0), paidAt: dayjs() }}
                onFinish={(v) => collect.mutate(v)}
              >
                <Flex gap={12} wrap>
                  <Form.Item name="amount" label="المبلغ" rules={[{ required: true, message: 'اكتب المبلغ' }]}>
                    <InputNumber min={1} max={remaining} addonAfter="ج.م" style={{ width: 170 }} />
                  </Form.Item>
                  <Form.Item name="technicianId" label="اتحصّل" style={{ minWidth: 200 }}>
                    <Select
                      allowClear
                      placeholder="في المكتب"
                      options={(techs ?? []).filter((t) => t.isActive).map((t) => ({ value: t.technicianId, label: `مع الفني ${t.name}` }))}
                    />
                  </Form.Item>
                  <Form.Item name="paidAt" label="يوم الدفع">
                    <DatePicker disabledDate={(d) => d.isAfter(dayjs().endOf('day'))} />
                  </Form.Item>
                </Flex>
                <Form.Item name="note" label="ملاحظة"><Input placeholder="رقم الإيصال أو أي تفاصيل" /></Form.Item>
                <Flex justify="space-between" align="center" wrap gap={8}>
                  <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                    المبلغ بيتخصم من أقدم قسط الأول. لو مع فني هيتضاف على عهدته النقدية.
                  </Typography.Text>
                  <Button type="primary" htmlType="submit" loading={collect.isPending}>تسجيل</Button>
                </Flex>
              </Form>
            </Card>
          )}

          <Table<Installment>
            size="small"
            rowKey="id"
            pagination={false}
            dataSource={p.installments}
            scroll={{ y: 340 }}
            columns={[
              { title: '#', dataIndex: 'seq', width: 50 },
              { title: 'الميعاد', dataIndex: 'dueAt', width: 120, render: fmtDate },
              { title: 'القيمة', dataIndex: 'amount', width: 100, render: fmtMoney },
              { title: 'الحالة', render: (_, i) => statusTag(i) },
              {
                title: '',
                width: 90,
                render: (_, i) => can('customer.write') && Number(i.paidAmount) < Number(i.amount)
                  ? <Reschedule item={i} onDone={() => refresh(p.device.id, p.device.customer.id)} /> : null,
              },
            ]}
          />
          {p.installments.some((i) => i.note) && (
            <Typography.Text type="secondary" style={{ fontSize: 12 }}>
              {[...new Set(p.installments.map((i) => i.note).filter(Boolean))].join(' · ')}
            </Typography.Text>
          )}

          <div>
            <Typography.Text strong>التحصيلات</Typography.Text>
            {p.device.activities.length === 0 ? <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="مفيش تحصيلات مسجلة" /> : (
              <Table
                size="small"
                rowKey="id"
                pagination={false}
                style={{ marginTop: 6 }}
                dataSource={p.device.activities}
                columns={[
                  { title: 'التاريخ', dataIndex: 'occurredAt', width: 120, render: fmtDate },
                  { title: 'المبلغ', dataIndex: 'amount', width: 100, render: (v) => (v ? fmtMoney(v) : '—') },
                  { title: 'البيان', dataIndex: 'text', render: (v, a) => <>{v}{a.staffName && <Typography.Text type="secondary"> · {a.staffName}</Typography.Text>}</> },
                ]}
              />
            )}
          </div>
        </Flex>
      )}
    </Drawer>
  );
}

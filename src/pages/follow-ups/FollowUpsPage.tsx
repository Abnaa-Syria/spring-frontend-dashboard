import { CalendarOutlined, DownOutlined, PhoneOutlined } from '@ant-design/icons';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  App, Button, Card, DatePicker, Dropdown, Flex, Form, Input, Modal, Segmented, Select, Space, Table, Tag, Tooltip, Typography,
} from 'antd';
import dayjs, { type Dayjs } from 'dayjs';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { PageHeader } from '../../components/PageHeader';
import { api, errorMessage, type Page } from '../../lib/api';
import { useAuth } from '../../lib/auth';
import { fmtDate, fmtMoney, fmtNumber } from '../../lib/format';

type Segment = 'active' | 'dormant' | 'postponed';
type Outcome = 'BOOKED' | 'NO_ANSWER' | 'POSTPONED' | 'WRONG_NUMBER' | 'SWITCHED_COMPANY' | 'REFUSED';

interface FollowUpRow {
  id: number;
  legacyDeviceId: string | null;
  line: string | null;
  modelName: string;
  isExternal: boolean;
  nextMaintenanceAt: string | null;
  followUpAt: string | null;
  lastActivityAt: string | null;
  customer: { id: number; name: string; phone: string; altPhone: string | null };
  address: { city: string; area: string | null; street: string | null } | null;
  dueStages: { stage: number; name: string; dueAt: string }[];
  installmentsDue: string;
  lastActivity: { occurredAt: string; text: string; staffName: string | null } | null;
}

type FollowUpPage = Page<FollowUpRow> & { counts: Record<Segment, number> };

const SLOTS = ['09:00-12:00', '12:00-15:00', '15:00-18:00', '18:00-21:00'];

const SEGMENT_HINT: Record<Segment, string> = {
  active: 'عملاء اتعاملوا مع الشركة في آخر 18 شهر وميعاد مراحلهم جه',
  dormant: 'آخر تعامل معاهم من أكتر من 18 شهر: مكالمة لاسترجاعهم',
  postponed: 'اتأجلوا أو ماردوش: هيرجعوا للقايمة في ميعادهم',
};

function overdueTag(date: string) {
  const days = dayjs().startOf('day').diff(dayjs(date).startOf('day'), 'day');
  if (days <= 0) return <Tag color="orange">{days === 0 ? 'النهارده' : `بعد ${-days} يوم`}</Tag>;
  const label = days < 60 ? `${days} يوم` : days < 730 ? `${Math.round(days / 30.4)} شهر` : `${Math.floor(days / 365)} سنة`;
  return <Tag color="red">متأخر {label}</Tag>;
}

/** The call-center list: who to call today, and one click to record what happened. */
export function FollowUpsPage() {
  const { can } = useAuth();
  const { message } = App.useApp();
  const qc = useQueryClient();
  const [segment, setSegment] = useState<Segment>('active');
  const [days, setDays] = useState(7);
  const [line, setLine] = useState<string>();
  const [area, setArea] = useState('');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [dialog, setDialog] = useState<{ row: FollowUpRow; outcome: Outcome }>();
  const [form] = Form.useForm();

  const params = { segment, days, line, area: area || undefined, search: search || undefined, page, pageSize: 25 };
  const { data, isFetching } = useQuery({
    queryKey: ['follow-ups', params],
    queryFn: async () => (await api.get<FollowUpPage>('/follow-ups', { params })).data,
    placeholderData: keepPreviousData,
  });
  const { data: lines } = useQuery({
    queryKey: ['customer-lines'],
    queryFn: async () => (await api.get<{ line: string; devices: number }[]>('/customers/lines')).data,
    staleTime: 5 * 60_000,
  });

  const record = useMutation({
    mutationFn: async (v: { row: FollowUpRow; outcome: Outcome; note?: string; followUpAt?: Dayjs; kind?: string; preferredDate?: Dayjs; preferredSlot?: string }) =>
      (await api.post<{ serviceRequest: { number: string } | null }>(`/follow-ups/${v.row.id}/outcome`, {
        outcome: v.outcome,
        note: v.note?.trim() || undefined,
        followUpAt: v.followUpAt?.startOf('day').hour(9).toISOString(),
        ...(v.outcome === 'BOOKED' && {
          booking: { kind: v.kind, preferredDate: v.preferredDate?.format('YYYY-MM-DD'), preferredSlot: v.preferredSlot },
        }),
      })).data,
    onSuccess: (res, v) => {
      message.success(res.serviceRequest ? `اتحجزت الزيارة ${res.serviceRequest.number}` : `اتسجل: ${v.row.customer.name}`);
      setDialog(undefined);
      form.resetFields();
      qc.invalidateQueries({ queryKey: ['follow-ups'] });
      qc.invalidateQueries({ queryKey: ['customer', v.row.customer.id] });
      qc.invalidateQueries({ queryKey: ['customer-activities', v.row.customer.id] });
    },
    onError: (e) => message.error(errorMessage(e)),
  });

  const open = (row: FollowUpRow, outcome: Outcome) => {
    form.resetFields();
    form.setFieldsValue({ kind: 'CARTRIDGE_REPLACEMENT', followUpAt: outcome === 'REFUSED' ? dayjs().add(3, 'month') : undefined });
    setDialog({ row, outcome });
  };
  const quick = (row: FollowUpRow, outcome: Outcome) => record.mutate({ row, outcome });
  const reset = <T,>(set: (v: T) => void) => (v: T) => { set(v); setPage(1); };

  return (
    <>
      <PageHeader title="مكالمات المتابعة" subtitle="العملاء اللي ميعاد مراحلهم جه: اتصل وسجّل النتيجة بضغطة" />
      <Card className="table-card">
        <div className="table-toolbar" style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
          <Segmented<Segment>
            value={segment}
            onChange={reset(setSegment)}
            options={[
              { value: 'active', label: `نشطين (${fmtNumber(data?.counts.active ?? 0)})` },
              { value: 'dormant', label: `منقطعين (${fmtNumber(data?.counts.dormant ?? 0)})` },
              { value: 'postponed', label: `مؤجلين (${fmtNumber(data?.counts.postponed ?? 0)})` },
            ]}
          />
          <Select
            value={days}
            onChange={reset(setDays)}
            style={{ width: 150 }}
            options={[{ value: 0, label: 'المستحق لحد النهارده' }, { value: 7, label: 'خلال أسبوع' }, { value: 30, label: 'خلال شهر' }]}
          />
          {!!lines?.length && (
            <Select allowClear placeholder="كل الخطوط" style={{ width: 130 }} value={line} onChange={reset(setLine)}
              options={lines.map((l) => ({ value: l.line, label: `خط ${l.line}` }))} />
          )}
          <Input.Search allowClear placeholder="القرية / المنطقة" style={{ width: 180 }} onSearch={(v) => reset(setArea)(v.trim())} />
          <Input.Search allowClear placeholder="اسم، موبايل أو رقم كارت" style={{ width: 220 }} onSearch={(v) => reset(setSearch)(v.trim())} />
          <Typography.Text type="secondary" style={{ fontSize: 12 }}>{SEGMENT_HINT[segment]}</Typography.Text>
        </div>
        <Table<FollowUpRow>
          rowKey="id"
          loading={isFetching}
          dataSource={data?.items}
          scroll={{ x: 1150 }}
          pagination={{ current: page, pageSize: 25, total: data?.total, onChange: setPage, showSizeChanger: false, showTotal: (t) => `${fmtNumber(t)} جهاز` }}
          columns={[
            {
              title: 'العميل',
              width: 220,
              render: (_, r) => (
                <Flex vertical gap={2}>
                  <Link to={`/customers/${r.customer.id}`} target="_blank"><Typography.Text strong>{r.customer.name}</Typography.Text></Link>
                  <Space size={4} wrap>
                    {r.legacyDeviceId && <Tag>كارت {r.legacyDeviceId}</Tag>}
                    {r.line && <Tag color="blue">{r.line}</Tag>}
                    {r.isExternal && <Tag color="purple">خارجي</Tag>}
                  </Space>
                </Flex>
              ),
            },
            {
              title: 'التليفون',
              width: 140,
              render: (_, r) => (
                <Flex vertical>
                  {r.customer.phone ? <a href={`tel:${r.customer.phone}`} dir="ltr"><PhoneOutlined /> {r.customer.phone}</a> : <Typography.Text type="danger">مفيش رقم</Typography.Text>}
                  {r.customer.altPhone && <a href={`tel:${r.customer.altPhone}`} dir="ltr" style={{ fontSize: 12 }}>{r.customer.altPhone}</a>}
                </Flex>
              ),
            },
            {
              title: 'المنطقة',
              width: 140,
              render: (_, r) => (r.address ? [r.address.area, r.address.city].filter((v, i, a) => v && a.indexOf(v) === i).join('، ') : '—'),
            },
            {
              title: 'المستحق',
              render: (_, r) => (
                <Flex vertical gap={4}>
                  {r.nextMaintenanceAt && overdueTag(r.nextMaintenanceAt)}
                  <Typography.Text style={{ fontSize: 12 }}>{r.dueStages.map((s) => s.name).join(' + ') || 'صيانة دورية'}</Typography.Text>
                  {Number(r.installmentsDue) > 0 && <Tag color="gold">قسط مستحق {fmtMoney(r.installmentsDue)}</Tag>}
                </Flex>
              ),
            },
            {
              title: segment === 'postponed' ? 'يتصل يوم' : 'آخر تعامل',
              width: 230,
              render: (_, r) => (
                <Flex vertical gap={2}>
                  {segment === 'postponed' && r.followUpAt && <Typography.Text strong>{fmtDate(r.followUpAt)}</Typography.Text>}
                  {r.lastActivity ? (
                    <Tooltip title={r.lastActivity.text}>
                      <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                        {fmtDate(r.lastActivity.occurredAt)}{r.lastActivity.staffName && ` · ${r.lastActivity.staffName}`}
                      </Typography.Text>
                      <Typography.Paragraph ellipsis={{ rows: 2 }} style={{ margin: 0, fontSize: 12 }}>{r.lastActivity.text}</Typography.Paragraph>
                    </Tooltip>
                  ) : <Typography.Text type="secondary">مفيش تعامل مسجل</Typography.Text>}
                </Flex>
              ),
            },
            {
              title: 'نتيجة المكالمة',
              width: 260,
              fixed: 'right',
              render: (_, r) => (
                <Space size={6} wrap>
                  {can('service.write') && <Button size="small" type="primary" onClick={() => open(r, 'BOOKED')}>حجز زيارة</Button>}
                  <Button size="small" loading={record.isPending && record.variables?.row.id === r.id && record.variables.outcome === 'NO_ANSWER'}
                    onClick={() => quick(r, 'NO_ANSWER')}>مش بيرد</Button>
                  <Button size="small" icon={<CalendarOutlined />} onClick={() => open(r, 'POSTPONED')}>أجّل</Button>
                  <Dropdown
                    trigger={['click']}
                    menu={{
                      items: [
                        { key: 'WRONG_NUMBER', label: 'الرقم غلط / مش مجمّع' },
                        { key: 'REFUSED', label: 'مش عايز يغيّر دلوقتي' },
                        { key: 'SWITCHED_COMPANY', label: 'بيتعامل مع شركة تانية', danger: true },
                      ],
                      onClick: ({ key }) => open(r, key as Outcome),
                    }}
                  >
                    <Button size="small">نتيجة تانية <DownOutlined /></Button>
                  </Dropdown>
                </Space>
              ),
            },
          ]}
        />
      </Card>

      <Modal
        open={!!dialog}
        title={dialog && `${{
          BOOKED: 'حجز زيارة', POSTPONED: 'تأجيل المكالمة', WRONG_NUMBER: 'رقم غلط', REFUSED: 'مش عايز يغيّر دلوقتي',
          SWITCHED_COMPANY: 'بيتعامل مع شركة تانية', NO_ANSWER: 'مش بيرد',
        }[dialog.outcome]} — ${dialog.row.customer.name}`}
        okText="تسجيل"
        cancelText="رجوع"
        okButtonProps={{ danger: dialog?.outcome === 'SWITCHED_COMPANY' }}
        confirmLoading={record.isPending}
        onCancel={() => setDialog(undefined)}
        onOk={() => form.submit()}
        destroyOnHidden
      >
        {dialog && (
          <Form form={form} layout="vertical" onFinish={(v) => record.mutate({ ...v, row: dialog.row, outcome: dialog.outcome })}>
            {dialog.outcome === 'BOOKED' && (
              <>
                <Typography.Paragraph type="secondary">
                  المستحق: {dialog.row.dueStages.map((s) => s.name).join(' + ') || 'صيانة دورية'}. الطلب هيظهر في توزيع المهام عشان يتعيّن له فني.
                </Typography.Paragraph>
                <Flex gap={12} wrap>
                  <Form.Item name="kind" label="نوع الزيارة" style={{ minWidth: 170 }}>
                    <Select options={[
                      { value: 'CARTRIDGE_REPLACEMENT', label: 'تغيير شمعات' },
                      { value: 'PERIODIC_MAINTENANCE', label: 'صيانة دورية' },
                      { value: 'FAULT_REPORT', label: 'إصلاح عطل' },
                    ]} />
                  </Form.Item>
                  <Form.Item name="preferredDate" label="اليوم" rules={[{ required: true, message: 'حدد اليوم' }]}>
                    <DatePicker disabledDate={(d) => d.isBefore(dayjs().startOf('day'))} />
                  </Form.Item>
                  <Form.Item name="preferredSlot" label="الفترة" style={{ minWidth: 140 }}>
                    <Select allowClear options={SLOTS.map((s) => ({ value: s, label: s }))} />
                  </Form.Item>
                </Flex>
              </>
            )}
            {(dialog.outcome === 'POSTPONED' || dialog.outcome === 'REFUSED') && (
              <Form.Item name="followUpAt" label="نتصل تاني يوم" rules={[{ required: dialog.outcome === 'POSTPONED', message: 'حدد الميعاد' }]}>
                <DatePicker disabledDate={(d) => !d.isAfter(dayjs().endOf('day'))} />
              </Form.Item>
            )}
            {dialog.outcome === 'WRONG_NUMBER' && (
              <Typography.Paragraph type="secondary">هيرجع للقايمة بعد شهر. صحّح الرقم من صفحة العميل لو عرفت الرقم الصح.</Typography.Paragraph>
            )}
            {dialog.outcome === 'SWITCHED_COMPANY' && (
              <Typography.Paragraph type="secondary">الجهاز هيتعلّم "غير نشط" وهيخرج من المتابعة والتذكيرات.</Typography.Paragraph>
            )}
            <Form.Item name="note" label="ملاحظة">
              <Input.TextArea rows={2} placeholder="أي تفاصيل قالها العميل" />
            </Form.Item>
          </Form>
        )}
      </Modal>
    </>
  );
}

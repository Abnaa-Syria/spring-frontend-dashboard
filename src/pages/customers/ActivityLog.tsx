import { PlusOutlined } from '@ant-design/icons';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { App, Button, Card, DatePicker, Flex, Form, Input, InputNumber, Select, Table, Typography } from 'antd';
import dayjs, { type Dayjs } from 'dayjs';
import { useState } from 'react';
import { EnumTag } from '../../components/EnumTag';
import { api, errorMessage, type Page } from '../../lib/api';
import { fmtDate, fmtDateTime, fmtMoney, fmtNumber } from '../../lib/format';
import { ACTIVITY_KIND, options, type ActivityKind } from '../../lib/labels';
import type { Activity, CustomerDevice } from './types';

type ActivityPage = Page<Activity> & { lastActivityAt: string | null };

const deviceLabel = (d: CustomerDevice) => (d.legacyDeviceId ? `كارت ${d.legacyDeviceId}` : d.product?.nameAr ?? d.modelName);

/** The customer's history (the table at the bottom of the Excel card) and a form to log a call or a note. */
export function ActivityLog({ customerId, devices, deviceId, onDeviceChange }: {
  customerId: number;
  devices: CustomerDevice[];
  deviceId?: number;
  onDeviceChange: (id?: number) => void;
}) {
  const { message } = App.useApp();
  const qc = useQueryClient();
  const [kind, setKind] = useState<ActivityKind>();
  const [page, setPage] = useState(1);
  const [adding, setAdding] = useState(false);
  const [form] = Form.useForm();

  const { data, isFetching } = useQuery({
    queryKey: ['customer-activities', customerId, deviceId, kind, page],
    queryFn: async () => (await api.get<ActivityPage>(`/customers/${customerId}/activities`, {
      params: { deviceId, kind, page, pageSize: 50 },
    })).data,
    placeholderData: keepPreviousData,
  });

  const add = useMutation({
    mutationFn: async (v: { kind: ActivityKind; text: string; deviceId?: number; amount?: number; occurredAt?: Dayjs }) =>
      api.post(`/customers/${customerId}/activities`, { ...v, occurredAt: v.occurredAt?.toISOString() }),
    onSuccess: () => {
      message.success('تم التسجيل');
      form.resetFields();
      setAdding(false);
      setPage(1);
      qc.invalidateQueries({ queryKey: ['customer-activities', customerId] });
      qc.invalidateQueries({ queryKey: ['customer', customerId] });
    },
    onError: (e) => message.error(errorMessage(e)),
  });

  const byId = new Map(devices.map((d) => [d.id, d]));

  return (
    <>
      <Flex gap={8} wrap align="center" style={{ marginBottom: 12 }}>
        {devices.length > 1 && (
          <Select
            allowClear
            placeholder="كل الأجهزة"
            style={{ minWidth: 180 }}
            value={deviceId}
            onChange={(v) => { onDeviceChange(v); setPage(1); }}
            options={devices.map((d) => ({ value: d.id, label: deviceLabel(d) }))}
          />
        )}
        <Select
          allowClear
          placeholder="كل الأنواع"
          style={{ minWidth: 150 }}
          value={kind}
          onChange={(v) => { setKind(v); setPage(1); }}
          options={options(ACTIVITY_KIND)}
        />
        {data?.lastActivityAt && <Typography.Text type="secondary">آخر تعامل: {fmtDate(data.lastActivityAt)}</Typography.Text>}
        <div style={{ flex: 1 }} />
        <Button type="primary" icon={<PlusOutlined />} onClick={() => setAdding((v) => !v)}>تسجيل مكالمة / ملاحظة</Button>
      </Flex>

      {adding && (
        <Card size="small" style={{ marginBottom: 12 }}>
          <Form
            form={form}
            layout="vertical"
            initialValues={{ kind: 'FOLLOW_UP', deviceId: deviceId ?? (devices.length === 1 ? devices[0].id : undefined) }}
            onFinish={(v) => add.mutate(v)}
          >
            <Flex gap={12} wrap>
              <Form.Item name="kind" label="النوع" rules={[{ required: true }]} style={{ minWidth: 150 }}>
                <Select options={options(ACTIVITY_KIND)} />
              </Form.Item>
              {devices.length > 0 && (
                <Form.Item name="deviceId" label="الجهاز" style={{ minWidth: 160 }}>
                  <Select allowClear options={devices.map((d) => ({ value: d.id, label: deviceLabel(d) }))} />
                </Form.Item>
              )}
              <Form.Item name="amount" label="المبلغ (لو فيه تحصيل)">
                <InputNumber min={0} style={{ width: 150 }} />
              </Form.Item>
              <Form.Item name="occurredAt" label="التاريخ" tooltip="فاضي = دلوقتي">
                <DatePicker showTime format="YYYY-MM-DD HH:mm" disabledDate={(d) => d.isAfter(dayjs().endOf('day'))} />
              </Form.Item>
            </Flex>
            <Form.Item name="text" label="البيان" rules={[{ required: true, min: 2, message: 'اكتب اللي حصل' }]}>
              <Input.TextArea rows={2} placeholder="مثلاً: تم الاتصال بالعميل لتغيير المرحلة الأولى، حدد ميعاد يوم السبت" />
            </Form.Item>
            <Flex gap={8}>
              <Button type="primary" htmlType="submit" loading={add.isPending}>حفظ</Button>
              <Button onClick={() => setAdding(false)}>إلغاء</Button>
            </Flex>
          </Form>
        </Card>
      )}

      <Table<Activity>
        size="small"
        rowKey="id"
        loading={isFetching}
        dataSource={data?.items}
        scroll={{ x: 760 }}
        pagination={{
          current: page, pageSize: 50, total: data?.total, onChange: setPage, showSizeChanger: false,
          showTotal: (t) => `${fmtNumber(t)} سطر`,
        }}
        columns={[
          {
            title: 'التاريخ', dataIndex: 'occurredAt', width: 130, className: 'nowrap',
            render: (v: string, a) => (a.isLegacy ? fmtDate(v) : fmtDateTime(v)),
          },
          ...(devices.length > 1 && !deviceId ? [{
            title: 'الجهاز', width: 100,
            render: (_: unknown, a: Activity) => (a.deviceId && byId.get(a.deviceId) ? deviceLabel(byId.get(a.deviceId)!) : '—'),
          }] : []),
          { title: 'الحالة', width: 100, render: (_, a) => <EnumTag map={ACTIVITY_KIND} value={a.kind} /> },
          { title: 'البيان', dataIndex: 'text', render: (v: string) => <span style={{ whiteSpace: 'pre-line' }}>{v}</span> },
          {
            title: 'ممثل الشركة', width: 130,
            render: (_, a) => (
              <>
                {a.createdBy?.name ?? a.staffName ?? '—'}
                {a.isLegacy && <div><Typography.Text type="secondary" style={{ fontSize: 11 }}>من الإكسل</Typography.Text></div>}
              </>
            ),
          },
          { title: 'القيمة', dataIndex: 'amount', width: 100, render: (v: string | null) => (v ? fmtMoney(v) : '—') },
        ]}
      />
    </>
  );
}

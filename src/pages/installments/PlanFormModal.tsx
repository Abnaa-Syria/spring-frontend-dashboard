import { useMutation } from '@tanstack/react-query';
import { App, DatePicker, Flex, Form, InputNumber, Modal, Typography } from 'antd';
import dayjs, { type Dayjs } from 'dayjs';
import { api, errorMessage } from '../../lib/api';
import { fmtMoney } from '../../lib/format';
import { useInstallmentsRefresh } from './InstallmentDrawer';

interface Values { total: number; downPayment: number; installmentCount: number; startsAt: Dayjs }

/** A device sold on installments: total, down payment, number of monthly installments and the first due date. */
export function PlanFormModal({ device, customerId, onClose }: {
  device: { id: number; price: string | null } | null;
  customerId: number;
  onClose: () => void;
}) {
  const { message } = App.useApp();
  const refresh = useInstallmentsRefresh();
  const [form] = Form.useForm<Values>();
  const v = Form.useWatch([], form);
  const each = v?.total && v.installmentCount ? Math.floor((v.total - (v.downPayment ?? 0)) / v.installmentCount) : 0;

  const save = useMutation({
    mutationFn: async (x: Values) => api.post('/installments', { ...x, deviceId: device!.id, startsAt: x.startsAt.format('YYYY-MM-DD') }),
    onSuccess: () => { message.success('اتعملت خطة الأقساط'); refresh(device!.id, customerId); onClose(); },
    onError: (e) => message.error(errorMessage(e)),
  });

  return (
    <Modal
      open={!!device}
      title="خطة أقساط للجهاز"
      okText="حفظ"
      cancelText="رجوع"
      confirmLoading={save.isPending}
      onCancel={onClose}
      onOk={() => form.submit()}
      destroyOnHidden
    >
      <Form
        form={form}
        layout="vertical"
        preserve={false}
        initialValues={{ total: device?.price ? Number(device.price) : undefined, downPayment: 0, installmentCount: 10, startsAt: dayjs().add(1, 'month') }}
        onFinish={(x) => save.mutate(x)}
      >
        <Flex gap={12} wrap>
          <Form.Item name="total" label="ثمن الجهاز بالتقسيط" rules={[{ required: true, message: 'اكتب الإجمالي' }]}>
            <InputNumber min={1} addonAfter="ج.م" style={{ width: 180 }} />
          </Form.Item>
          <Form.Item
            name="downPayment"
            label="المقدم"
            dependencies={['total']}
            rules={[({ getFieldValue }) => ({
              validator: (_, d) => (d == null || d < (getFieldValue('total') ?? 0) ? Promise.resolve() : Promise.reject(new Error('المقدم لازم يكون أقل من الإجمالي'))),
            })]}
          >
            <InputNumber min={0} addonAfter="ج.م" style={{ width: 160 }} />
          </Form.Item>
        </Flex>
        <Flex gap={12} wrap>
          <Form.Item name="installmentCount" label="عدد الأقساط (شهري)" rules={[{ required: true }]}>
            <InputNumber min={1} max={60} style={{ width: 150 }} />
          </Form.Item>
          <Form.Item name="startsAt" label="ميعاد أول قسط" rules={[{ required: true }]}>
            <DatePicker />
          </Form.Item>
        </Flex>
        {each > 0 && (
          <Typography.Text type="secondary">
            القسط حوالي <b>{fmtMoney(each)}</b> كل شهر (آخر قسط بياخد الكسور).
          </Typography.Text>
        )}
      </Form>
    </Modal>
  );
}

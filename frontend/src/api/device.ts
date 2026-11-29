import request from './request'
import type { Device, DeviceQuery, DeviceRequest, PageResult } from './types'

export const listDevices = (params: DeviceQuery): Promise<PageResult<Device>> =>
  request.get('/devices', { params })
export const getDevice = (id: number): Promise<Device> => request.get(`/devices/${id}`)
export const createDevice = (data: DeviceRequest): Promise<Device> => request.post('/devices', data)
export const updateDevice = (id: number, data: DeviceRequest): Promise<Device> =>
  request.put(`/devices/${id}`, data)
export const changeDeviceStatus = (id: number, enable: boolean): Promise<Device> =>
  request.patch(`/devices/${id}/status?enable=${enable}`)
export const deleteDevice = (id: number): Promise<void> => request.delete(`/devices/${id}`)

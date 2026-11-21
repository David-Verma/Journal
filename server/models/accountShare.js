import mongoose from 'mongoose';
const accountShareSchema = new mongoose.Schema({
  senderId:{type:mongoose.Schema.Types.ObjectId,ref:'User',required:true,index:true},
  recipientId:{type:mongoose.Schema.Types.ObjectId,ref:'User',required:true,index:true},
  senderAccountNumber:{type:String,required:true}, recipientAccountNumber:{type:String,required:true},
  title:{type:String,required:true,maxlength:160}, scope:{type:String,enum:['watchlist','day','week','month'],required:true},
  startDate:{type:String,required:true},endDate:{type:String,required:true},snapshot:{type:mongoose.Schema.Types.Mixed,required:true},
  status:{type:String,enum:['sent','received','revoked'],default:'received'},createdAt:{type:Date,default:Date.now}
});
accountShareSchema.index({senderId:1,createdAt:-1}); accountShareSchema.index({recipientId:1,createdAt:-1});
export const AccountShare = mongoose.models.AccountShare || mongoose.model('AccountShare',accountShareSchema);
